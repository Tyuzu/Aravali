package maps

import (
	"testing"

	"go.mongodb.org/mongo-driver/bson"
)

func TestIsPetrolPumpPlaceUsesPlaceMetadata(t *testing.T) {
	tests := []struct {
		name string
		doc  bson.M
		want bool
	}{
		{name: "subcategory", doc: bson.M{"category": "Petrol Pump"}, want: true},
		{name: "service category tag", doc: bson.M{"category": "Services", "tags": bson.A{"Fuel station"}}, want: true},
		{name: "custom field", doc: bson.M{"custom_fields": bson.M{"service": "Petroleum"}}, want: true},
		{name: "ordinary place", doc: bson.M{"category": "Restaurant"}, want: false},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := isPetrolPumpPlace(test.doc, "Example place"); got != test.want {
				t.Errorf("isPetrolPumpPlace() = %v, want %v", got, test.want)
			}
		})
	}
}

func TestStableMapPositionIsRepeatableAndVisible(t *testing.T) {
	x1, y1 := stableMapPosition("place:9UBa9WmxsnyFUL:Example petrol pump")
	x2, y2 := stableMapPosition("place:9UBa9WmxsnyFUL:Example petrol pump")
	if x1 != x2 || y1 != y2 {
		t.Fatalf("stableMapPosition() changed between calls: (%v, %v) and (%v, %v)", x1, y1, x2, y2)
	}
	if x1 < 15 || x1 >= 85 || y1 < 15 || y1 >= 85 {
		t.Fatalf("approximate marker is outside the visible map area: (%v, %v)", x1, y1)
	}
}
