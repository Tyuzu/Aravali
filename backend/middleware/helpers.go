package middleware

import (
	"fmt"
	"os"
	"scav/config"
	"strings"

	"github.com/golang-jwt/jwt/v5"
)

// ----------------------
// JWT Helpers
// ----------------------

func ExtractBearerToken(header string) string {
	if len(header) > 7 && strings.HasPrefix(header, "Bearer ") {
		return header[7:]
	}
	return ""
}

func ParseToken(tokenString string) (*Claims, error) {
	claims := &Claims{}
	issuer := strings.TrimSpace(os.Getenv("JWT_ISSUER"))
	if issuer == "" {
		issuer = "scav"
	}
	audience := strings.TrimSpace(os.Getenv("JWT_AUDIENCE"))
	if audience == "" {
		audience = "scav-api"
	}
	parser := jwt.NewParser(
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithIssuer(issuer),
		jwt.WithAudience(audience),
	)
	_, err := parser.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (any, error) {
		return config.JwtSecret, nil
	})
	if err != nil || claims.UserID == "" {
		return nil, fmt.Errorf("unauthorized: %w", err)
	}
	return claims, nil
}

func ValidateJWT(tokenString string) (*Claims, error) {
	tokenString = ExtractBearerToken(tokenString)
	if tokenString == "" {
		return nil, fmt.Errorf("invalid token")
	}
	return ParseToken(tokenString)
}
