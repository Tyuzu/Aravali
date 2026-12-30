package baito

import (
	"time"
)

type Baito struct {
	BaitoId          string         `json:"baitoid"`
	EntityType       string         `json:"entityType" bson:"entitytype"`
	EntityID         string         `json:"entityId" bson:"entityid"`
	Title            string         `json:"title"`
	Description      string         `json:"description"`
	Category         string         `json:"category"`
	SubCategory      string         `json:"subcategory"`
	Location         string         `json:"location"`
	Wage             string         `json:"wage"`
	Phone            string         `json:"phone"`
	Requirements     string         `json:"requirements"`
	Banner           string         `json:"banner,omitempty"`
	Images           []string       `json:"images"`
	WorkHours        string         `json:"workHours"`
	Benefits         string         `json:"benefits,omitempty"`
	Email            string         `json:"email,omitempty"`
	Tags             []string       `json:"tags,omitempty"`
	Duration         string         `json:"duration,omitempty"`
	LastDateToApply  *time.Time     `json:"lastdate,omitempty"`
	CreatedAt        time.Time      `json:"createdAt"`
	UpdatedAt        time.Time      `json:"updatedAt,omitempty"`
	OwnerID          string         `json:"ownerId" bson:"ownerid"`
	Employer         *BaitoEmployer `json:"employer,omitempty"`
	ApplicationCount int            `json:"applicationcount"`
	Applied          bool           `json:"applied"`
	AppliedAt        *time.Time     `json:"appliedAt,omitempty"`
}

type BaitoEmployer struct {
	Name     string `json:"name"`
	Avatar   string `json:"avatar,omitempty"`
	Verified bool   `json:"verified"`
}

type BaitoApplication struct {
	BaitoAppId        string    `json:"baitoappid" bson:"baitoappid"`
	BaitoID           string    `json:"baitoid" bson:"baitoid"`
	UserID            string    `json:"userid" bson:"userid"`
	Username          string    `json:"username" bson:"username"`
	Pitch             string    `json:"pitch" bson:"pitch"`
	SubmittedAt       time.Time `json:"submittedAt" bson:"submittedAt"`
	LegacySubmittedAt time.Time `json:"-" bson:"submittedat"`
}

/* ---------- MODELS ---------- */

type BaitosResponse struct {
	BaitoId          string         `json:"baitoid"`
	Title            string         `json:"title"`
	Description      string         `json:"description"`
	Category         string         `json:"category"`
	SubCategory      string         `json:"subcategory"`
	Location         string         `json:"location"`
	Wage             string         `json:"wage"`
	Requirements     string         `json:"requirements"`
	BannerURL        string         `json:"banner,omitempty"`
	WorkHours        string         `json:"workHours"`
	Duration         string         `json:"duration,omitempty"`
	LastDateToApply  *time.Time     `json:"lastdate,omitempty"`
	CreatedAt        time.Time      `json:"createdAt"`
	OwnerID          string         `json:"ownerId" bson:"ownerid"`
	Employer         *BaitoEmployer `json:"employer,omitempty"`
	ApplicationCount int            `json:"applicationsCount"`
}
