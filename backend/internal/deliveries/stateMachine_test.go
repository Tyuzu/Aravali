package deliveries

import "testing"

func TestDeliveryStateTransitions(t *testing.T) {
	tests := []struct {
		name    string
		current string
		next    string
		wantErr bool
	}{
		{"claim", StatusCreated, StatusAssigned, false},
		{"cancel", StatusCreated, StatusCancelled, false},
		{"accept", StatusAssigned, StatusAccepted, false},
		{"pickup", StatusAccepted, StatusPickedUp, false},
		{"transit", StatusPickedUp, StatusInTransit, false},
		{"deliver", StatusInTransit, StatusDelivered, false},
		{"cannot deliver before transit", StatusAssigned, StatusDelivered, true},
		{"cannot restart cancelled", StatusCancelled, StatusCreated, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := ValidateTransition(tt.current, tt.next)
			if (err != nil) != tt.wantErr {
				t.Fatalf("ValidateTransition(%q, %q) error = %v, wantErr %v", tt.current, tt.next, err, tt.wantErr)
			}
		})
	}
}

func TestHandoverOTP(t *testing.T) {
	otp, hashed, err := generateHandoverOTP()
	if err != nil {
		t.Fatalf("generateHandoverOTP() error = %v", err)
	}
	if len(otp) != 6 {
		t.Fatalf("OTP length = %d, want 6", len(otp))
	}
	if hashHandoverOTP(otp) != hashed {
		t.Fatal("OTP hash does not match generated OTP")
	}
	if len(hashed) != 64 {
		t.Fatalf("OTP hash length = %d, want 64", len(hashed))
	}
}
