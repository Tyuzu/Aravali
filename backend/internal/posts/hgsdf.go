package posts

import (
	"encoding/json"
	"html"
	"net/http"
	"strings"
)

const (
	BlockText  = "text"
	BlockImage = "image"
	BlockCode  = "code"
	BlockVideo = "video"
)

const (
	PostStandard = "standard"
	PostGuide    = "guide"
	PostTutorial = "tutorial"
	PostRecipe   = "recipe"
)

const (
	CategoryReview = "Review"

	SubcategoryProduct = "Product"
	SubcategoryPlace   = "Place"
	SubcategoryEvent   = "Event"
)

type PostInput struct {
	Type        string
	Title       string
	Category    string
	Subcategory string
	ReferenceID string
	Blocks      []Block
	Hashtags    []string
}

func isValidPostType(t string) bool {
	switch t {
	case PostStandard,
		PostGuide,
		PostTutorial,
		PostRecipe:
		return true
	default:
		return false
	}
}

func requiresReference(category, subcategory string) bool {
	if category != CategoryReview {
		return false
	}

	switch subcategory {
	case SubcategoryProduct,
		SubcategoryPlace,
		SubcategoryEvent:
		return true
	default:
		return false
	}
}

func sanitizeTextBlock(b Block) (Block, bool) {
	b.Content = strings.TrimSpace(html.EscapeString(b.Content))
	return b, b.Content != ""
}

func sanitizeImageBlock(b Block) (Block, bool) {
	b.URL = strings.TrimSpace(b.URL)
	b.Alt = strings.TrimSpace(html.EscapeString(b.Alt))
	b.Caption = strings.TrimSpace(html.EscapeString(b.Caption))
	return b, b.URL != ""
}

func sanitizeCodeBlock(b Block) (Block, bool) {
	b.Language = strings.TrimSpace(html.EscapeString(b.Language))
	b.Content = strings.TrimSpace(html.EscapeString(b.Content))
	return b, b.Content != ""
}

func sanitizeVideoBlock(b Block) (Block, bool) {
	b.URL = strings.TrimSpace(b.URL)
	b.Caption = strings.TrimSpace(html.EscapeString(b.Caption))
	return b, b.URL != ""
}

func sanitizeBlocks(raw []Block) []Block {
	out := make([]Block, 0, len(raw))

	for _, b := range raw {
		var ok bool

		switch b.Type {
		case BlockText:
			b, ok = sanitizeTextBlock(b)

		case BlockImage:
			b, ok = sanitizeImageBlock(b)

		case BlockCode:
			b, ok = sanitizeCodeBlock(b)

		case BlockVideo:
			b, ok = sanitizeVideoBlock(b)

		default:
			continue
		}

		if ok {
			out = append(out, b)
		}
	}

	return out
}

func pickThumb(blocks []Block) string {
	for _, b := range blocks {
		if b.Type == BlockImage && b.URL != "" {
			return b.URL
		}
	}

	for _, b := range blocks {
		if b.Type == BlockVideo && b.URL != "" {
			return b.URL
		}
	}

	return ""
}

func parsePostInput(r *http.Request) (*PostInput, error) {
	if err := r.ParseMultipartForm(20 << 20); err != nil {
		return nil, err
	}

	postType := strings.TrimSpace(r.FormValue("type"))
	if postType == "" {
		postType = PostStandard
	}

	title := strings.TrimSpace(html.EscapeString(r.FormValue("title")))
	category := strings.TrimSpace(r.FormValue("category"))
	subcategory := strings.TrimSpace(r.FormValue("subcategory"))
	referenceID := strings.TrimSpace(r.FormValue("referenceId"))
	blocksRaw := r.FormValue("blocks")

	var blocksIn []Block
	if err := json.Unmarshal([]byte(blocksRaw), &blocksIn); err != nil {
		return nil, err
	}

	rawTags := r.MultipartForm.Value["hashtags"]
	hashtags := make([]string, 0, len(rawTags))

	for _, tag := range rawTags {
		tag = strings.TrimSpace(html.EscapeString(tag))
		if tag != "" {
			hashtags = append(hashtags, tag)
		}
	}

	return &PostInput{
		Type:        postType,
		Title:       title,
		Category:    category,
		Subcategory: subcategory,
		ReferenceID: referenceID,
		Blocks:      sanitizeBlocks(blocksIn),
		Hashtags:    hashtags,
	}, nil
}
