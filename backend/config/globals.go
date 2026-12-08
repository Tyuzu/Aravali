package config

import (
	"context"
)

var (
	JwtSecret          []byte
	RefreshTokenSecret []byte
	TicketHMACSecret   []byte
)

// Context keys
type ContextKey string

const RoleKey ContextKey = "role"
const UserIDKey ContextKey = "userid"
const UserNameKey ContextKey = "userName"

var Ctx = context.Background()
