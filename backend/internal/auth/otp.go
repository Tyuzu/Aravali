package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/mail"
	"net/smtp"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/resend/resend-go/v4"

	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/utils"
)

const OTPExpiry = 10 * time.Minute

/* ============================================================
   1. HANDLERS (HTTP LAYER)
============================================================ */

func RequestOTPHandler(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		var input RequestOTPInput
		dec := json.NewDecoder(r.Body)
		dec.DisallowUnknownFields()

		if err := dec.Decode(&input); err != nil || input.Email == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid input")
			return
		}

		err := ProcessOTPRequest(ctx, app, input.Email)
		if err != nil {
			if errors.Is(err, ErrInvalidEmail) {
				utils.RespondWithError(w, http.StatusBadRequest, "Invalid email")
				return
			}
			utils.RespondWithError(w, http.StatusInternalServerError, err.Error())
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{
			"message": "OTP sent if the email exists",
		})
	}
}

func VerifyOTPHandler(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		var input VerifyOTPInput
		dec := json.NewDecoder(r.Body)
		dec.DisallowUnknownFields()

		if err := dec.Decode(&input); err != nil || input.Email == "" || input.OTP == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid input")
			return
		}

		err := ProcessOTPVerification(ctx, app, input.Email, input.OTP)
		if err != nil {
			if errors.Is(err, ErrInvalidEmail) {
				utils.RespondWithError(w, http.StatusBadRequest, "Invalid email")
				return
			}
			if errors.Is(err, ErrOTPInvalidOrExpired) {
				utils.RespondWithError(w, http.StatusUnauthorized, "Invalid or expired OTP")
				return
			}
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to verify user")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{
			"message": "User verified successfully",
		})
	}
}

/* ============================================================
   2. SERVICES (BUSINESS LAYER)
============================================================ */

func ProcessOTPRequest(ctx context.Context, app *infra.Deps, rawEmail string) error {
	email, err := sanitizeEmailAddress(rawEmail)
	if err != nil {
		return ErrInvalidEmail
	}

	otp, err := GenerateOTP(6)
	if err != nil {
		return errors.New("Failed to generate OTP")
	}

	hashedOTP := hashPlainSHA256(otp)

	if err = SaveOTPCache(ctx, app, email, hashedOTP); err != nil {
		return errors.New("Failed to store OTP")
	}

	if err = SendEmailOTP(email, otp); err != nil {
		_ = DeleteOTPCache(ctx, app, email)
		return fmt.Errorf("failed to send OTP: %w", err)
	}

	_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.OTPRequested, mqevent.OTPRequestedPayload{})
	return nil
}

func ProcessOTPVerification(ctx context.Context, app *infra.Deps, rawEmail, inputOTP string) error {
	email, err := sanitizeEmailAddress(rawEmail)
	if err != nil {
		return ErrInvalidEmail
	}

	storedHashedOTP, err := GetOTPCache(ctx, app, email)
	// fmt.Println("storedHashedOTP: ", storedHashedOTP)
	if err != nil || len(storedHashedOTP) == 0 {
		return ErrOTPInvalidOrExpired
	}

	expectedHashedOTP := hashPlainSHA256(inputOTP)
	if subtle.ConstantTimeCompare([]byte(storedHashedOTP), []byte(expectedHashedOTP)) != 1 {
		return ErrOTPInvalidOrExpired
	}

	if _, err = UpdateUserVerificationStatus(ctx, app, email); err != nil {
		return err
	}

	_ = DeleteOTPCache(ctx, app, email)
	_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.OTPVerified, mqevent.OTPVerifiedPayload{})

	return nil
}

func GenerateOTP(length int) (string, error) {
	if length <= 0 {
		return "", errors.New("invalid length")
	}
	const digits = "0123456789"
	b := make([]byte, length)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	for i := 0; i < length; i++ {
		b[i] = digits[int(b[i])%len(digits)]
	}
	return string(b), nil
}

func sanitizeEmailAddress(raw string) (string, error) {
	address := strings.TrimSpace(raw)
	if address == "" || strings.ContainsAny(address, "\r\n") {
		return "", errors.New("invalid email")
	}

	parsed, err := mail.ParseAddress(address)
	if err != nil || parsed.Address == "" {
		return "", errors.New("invalid email")
	}

	email := strings.ToLower(strings.TrimSpace(parsed.Address))
	if !validateEmail(email) {
		return "", errors.New("invalid email")
	}

	return email, nil
}

func hashPlainSHA256(s string) string {
	h := sha256.New()
	h.Write([]byte(s))
	return hex.EncodeToString(h.Sum(nil))
}

func SendEmailOTP(toEmail, otp string) error {
	recipient, err := sanitizeEmailAddress(toEmail)
	if err != nil {
		return err
	}

	if apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY")); apiKey != "" {
		client := resend.NewClient(apiKey)
		from := strings.TrimSpace(os.Getenv("RESEND_FROM"))
		if from == "" {
			from = "onboarding@resend.dev"
		}
		params := &resend.SendEmailRequest{
			From:    from,
			To:      []string{recipient},
			Subject: "Email Verification",
			Text:    fmt.Sprintf("Your OTP is: %s\nIt expires in 10 minutes.", otp),
			Html:    fmt.Sprintf("<p>Your OTP is: <strong>%s</strong></p><p>It expires in 10 minutes.</p>", otp),
		}
		sent, err := client.Emails.Send(params)
		if err != nil {
			return fmt.Errorf("Resend delivery failed: %w", err)
		}
		if sent == nil || strings.TrimSpace(sent.Id) == "" {
			return errors.New("Resend returned no email ID")
		}
		return nil
	}

	from := strings.TrimSpace(os.Getenv("SMTP_USER"))
	pass := os.Getenv("SMTP_PASS")
	host := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if from == "" || pass == "" || host == "" || port == "" {
		return errors.New("SMTP not configured")
	}

	parsedFrom, err := mail.ParseAddress(from)
	if err != nil || parsedFrom == nil || parsedFrom.Address == "" {
		return errors.New("invalid SMTP sender address")
	}
	fromAddr := parsedFrom.Address

	portNum, err := strconv.Atoi(port)
	if err != nil || portNum < 1 || portNum > 65535 {
		return errors.New("invalid SMTP port")
	}
	if strings.ContainsAny(host, "\r\n\t ") || strings.Contains(host, "/") {
		return errors.New("invalid SMTP host")
	}

	serverAddr := net.JoinHostPort(host, port)
	var client *smtp.Client
	if portNum == 465 {
		tlsConn, dialErr := tls.Dial("tcp", serverAddr, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		if dialErr != nil {
			return fmt.Errorf("failed to connect to SMTP server: %w", dialErr)
		}
		client, err = smtp.NewClient(tlsConn, host)
	} else {
		client, err = smtp.Dial(serverAddr)
	}
	if err != nil {
		return fmt.Errorf("failed to connect to SMTP server: %w", err)
	}
	defer func() { _ = client.Close() }()

	if err := client.Hello("localhost"); err != nil {
		return fmt.Errorf("failed to start SMTP conversation: %w", err)
	}
	if portNum != 465 {
		ok, _ := client.Extension("STARTTLS")
		if ok {
			if err := client.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
				return fmt.Errorf("failed to start SMTP TLS: %w", err)
			}
		}
	}

	if err := client.Auth(smtp.PlainAuth("", fromAddr, pass, host)); err != nil {
		return fmt.Errorf("failed to authenticate SMTP client: %w", err)
	}
	if err := client.Mail(fromAddr); err != nil {
		return fmt.Errorf("failed to set SMTP sender: %w", err)
	}
	if err := client.Rcpt(recipient); err != nil {
		return fmt.Errorf("failed to set SMTP recipient: %w", err)
	}

	wc, err := client.Data()
	if err != nil {
		return fmt.Errorf("failed to open SMTP data writer: %w", err)
	}

	message := fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: Email Verification\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nYour OTP is: %s\r\nIt expires in 10 minutes.\r\n", fromAddr, recipient, otp)
	if _, err := wc.Write([]byte(message)); err != nil {
		_ = wc.Close()
		return fmt.Errorf("failed to write SMTP message: %w", err)
	}
	if err := wc.Close(); err != nil {
		return fmt.Errorf("failed to close SMTP message: %w", err)
	}
	if err := client.Quit(); err != nil {
		return fmt.Errorf("failed to quit SMTP session: %w", err)
	}
	return nil
}

/* ============================================================
   3. REPOSITORIES (DATA ACCESS / STORAGE LAYER)
============================================================ */

func SaveOTPCache(ctx context.Context, app *infra.Deps, email, hashedOTP string) error {
	key := "otp:" + email
	return app.Cache.SetWithExpiry(ctx, key, []byte(hashedOTP), OTPExpiry)
}

func GetOTPCache(ctx context.Context, app *infra.Deps, email string) ([]byte, error) {
	key := "otp:" + email
	return app.Cache.Get(ctx, key)
}

func DeleteOTPCache(ctx context.Context, app *infra.Deps, email string) error {
	key := "otp:" + email
	return app.Cache.Del(ctx, key)
}

func UpdateUserVerificationStatus(ctx context.Context, app *infra.Deps, email string) (any, error) {
	return VerifyUserEmail(ctx, app, email)
}
