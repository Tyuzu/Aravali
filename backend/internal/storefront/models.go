package storefront

type Item struct {
	Kind             string   `json:"kind"`
	ID               string   `json:"id"`
	Name             string   `json:"name"`
	Description      string   `json:"description,omitempty"`
	Price            float64  `json:"price"`
	Discount         float64  `json:"discount,omitempty"`
	Stock            float64  `json:"stock"`
	Category         string   `json:"category,omitempty"`
	SKU              string   `json:"sku,omitempty"`
	Image            string   `json:"image,omitempty"`
	Images           []string `json:"images,omitempty"`
	Source           string   `json:"source"`
	SourceEntityID   string   `json:"sourceEntityId,omitempty"`
	SourceEntityType string   `json:"sourceEntityType,omitempty"`
	Featured         bool     `json:"featured,omitempty"`
	AvailableFrom    string   `json:"availableFrom,omitempty"`
	AvailableTo      string   `json:"availableTo,omitempty"`
	CreatedAt        string   `json:"createdAt,omitempty"`
	UpdatedAt        string   `json:"updatedAt,omitempty"`
}

type Counts struct {
	Merch    int `json:"merch"`
	Products int `json:"products"`
	Tools    int `json:"tools"`
}

type Response struct {
	Owner  map[string]string `json:"owner"`
	Items  []Item            `json:"items"`
	Total  int               `json:"total"`
	Page   int               `json:"page"`
	Limit  int               `json:"limit"`
	Counts Counts            `json:"counts"`
}
