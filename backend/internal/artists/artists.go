package artists

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"time"

	"scav/config"
	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/utils"
)

func CreateArtist(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		if err := r.ParseMultipartForm(10 << 20); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Failed to parse form data")
			return
		}

		artist, _, _, err := parseArtistFormData(r, nil)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}

		artist.ArtistID = utils.GenerateRandomString(12)
		artist.EventIDs = []string{}

		if err := InsertArtist(ctx, app.DB, &artist); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to create artist")
			return
		}

		_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.ArtistCreatedEvent, mqevent.ArtistCreatedPayload{
			ArtistID:   artist.ArtistID,
			UserID:     artist.CreatorID,
			ArtistName: artist.Name,
			OccurredAt: time.Now().UTC(),
		})

		utils.RespondWithJSON(w, http.StatusCreated, artist)
	}
}

func UpdateArtist(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		idParam := utils.GetParam(r, "id")

		if err := r.ParseMultipartForm(20 << 20); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Failed to parse form data")
			return
		}

		var existing Artist
		if err := FindArtistByID(ctx, app.DB, idParam, &existing); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Artist not found")
			return
		}

		_, updateData, filesToDelete, err := parseArtistFormData(r, &existing)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}

		if len(updateData) == 0 {
			utils.RespondWithJSON(w, http.StatusOK, map[string]string{"message": "No changes detected"})
			return
		}

		if _, err := UpdateArtistByID(ctx, app.DB, idParam, updateData); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to update artist")
			return
		}

		for _, path := range filesToDelete {
			_ = os.Remove(path)
		}

		userID := utils.GetUserIDFromRequest(r)

		_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.ArtistUpdatedEvent, mqevent.ArtistUpdatedPayload{
			ArtistID:   idParam,
			UserID:     userID,
			OccurredAt: time.Now().UTC(),
		})

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{"message": "Artist updated"})
	}
}

func parseArtistFormData(r *http.Request, existing *Artist) (Artist, map[string]any, []string, error) {
	var artist Artist
	updateData := map[string]any{}
	filesToDelete := []string{}

	if existing != nil {
		artist = *existing
	}

	assignField := func(key string, target *string, existingVal string) {
		if val := strings.TrimSpace(r.FormValue(key)); val != "" {
			*target = val
			updateData[key] = val
		} else {
			*target = existingVal
		}
	}

	var name, bio, category, dob, place, country string
	if existing != nil {
		name, bio, category = existing.Name, existing.Bio, existing.Category
		dob, place, country = existing.DOB, existing.Place, existing.Country
	}

	assignField("name", &artist.Name, name)
	assignField("bio", &artist.Bio, bio)
	assignField("category", &artist.Category, category)
	assignField("dob", &artist.DOB, dob)
	assignField("place", &artist.Place, place)
	assignField("country", &artist.Country, country)

	if creatorID := utils.GetUserIDFromRequest(r); creatorID != "" {
		artist.CreatorID = creatorID
		updateData["creatorid"] = creatorID
	}

	if val := r.FormValue("genres"); val != "" {
		var genres []string
		for _, g := range strings.Split(val, ",") {
			if trimmed := strings.TrimSpace(g); trimmed != "" {
				genres = append(genres, trimmed)
			}
		}
		artist.Genres = genres
		updateData["genres"] = genres
	}

	if val := r.FormValue("socials"); val != "" {
		var socials map[string]string
		if err := json.Unmarshal([]byte(val), &socials); err == nil {
			artist.Socials = socials
		} else {
			artist.Socials = map[string]string{"raw": val}
		}
		updateData["socials"] = artist.Socials
	}

	return artist, updateData, filesToDelete, nil
}

func DeleteArtistByID(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		artistID := utils.GetParam(r, "id")
		userID := utils.GetUserIDFromRequest(r)

		var artist Artist
		if err := FindArtistByID(ctx, app.DB, artistID, &artist); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Artist not found")
			return
		}

		if _, err := DeleteArtistRecordByID(ctx, app.DB, artistID); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to delete artist")
			return
		}

		_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.ArtistUpdatedEvent, mqevent.ArtistUpdatedPayload{
			ArtistID:   artistID,
			UserID:     userID,
			OccurredAt: time.Now().UTC(),
		})

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{"message": "Artist deleted successfully"})
	}
}

func CreateArtistAlbum(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		artistID := utils.GetParam(r, "id")
		currentUserID := utils.GetUserIDFromRequest(r)

		if currentUserID == "" {
			utils.RespondWithError(w, http.StatusUnauthorized, "Authentication required")
			return
		}

		var artist Artist
		if err := FindArtistByID(ctx, app.DB, artistID, &artist); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Artist not found")
			return
		}
		if artist.CreatorID != currentUserID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the artist creator can add albums")
			return
		}

		var album ArtistAlbum
		if err := json.NewDecoder(r.Body).Decode(&album); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, ErrInvalidPayload.Error())
			return
		}
		album.Title = strings.TrimSpace(album.Title)
		album.Description = strings.TrimSpace(album.Description)
		album.ReleaseDate = strings.TrimSpace(album.ReleaseDate)
		if album.Title == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Album title is required")
			return
		}

		album.AlbumID = utils.GenerateRandomString(14)
		album.ArtistID = artistID
		album.Songs = []string{}
		if err := InsertArtistAlbum(ctx, app.DB, &album); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, ErrDatabase.Error())
			return
		}

		musicAlbum := map[string]any{
			"albumid":     album.AlbumID,
			"artistid":    artistID,
			"title":       album.Title,
			"releaseDate": album.ReleaseDate,
			"description": album.Description,
			"published":   album.Published,
			"songs":       []string{},
		}
		if err := app.DB.Insert(ctx, config.Collections.AlbumsCollection, musicAlbum); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Album created but failed to add it to music")
			return
		}

		utils.RespondWithJSON(w, http.StatusCreated, album)
	}
}

func AddSongToArtistAlbum(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		artistID := utils.GetParam(r, "id")
		albumID := utils.GetParam(r, "albumid")
		currentUserID := utils.GetUserIDFromRequest(r)

		if currentUserID == "" {
			utils.RespondWithError(w, http.StatusUnauthorized, "Authentication required")
			return
		}

		var artist Artist
		if err := FindArtistByID(ctx, app.DB, artistID, &artist); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Artist not found")
			return
		}
		if artist.CreatorID != currentUserID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the artist creator can modify albums")
			return
		}

		var album ArtistAlbum
		if err := FindArtistAlbumByID(ctx, app.DB, artistID, albumID, &album); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Album not found")
			return
		}

		var body struct {
			SongID string `json:"songid"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.SongID) == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Song ID is required")
			return
		}

		addUpdate := map[string]any{"$addToSet": map[string]any{"songs": body.SongID}}
		if err := UpdateArtistAlbumSongs(ctx, app.DB, artistID, albumID, addUpdate); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, ErrDatabase.Error())
			return
		}
		if _, err := app.DB.UpdateOne(ctx, config.Collections.AlbumsCollection,
			map[string]any{"albumid": albumID, "artistid": artistID}, addUpdate); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to update music album")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{"message": "Song added to album", "songid": body.SongID})
	}
}

func RemoveSongFromArtistAlbum(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		artistID := utils.GetParam(r, "id")
		albumID := utils.GetParam(r, "albumid")
		songID := utils.GetParam(r, "songid")
		currentUserID := utils.GetUserIDFromRequest(r)

		if currentUserID == "" {
			utils.RespondWithError(w, http.StatusUnauthorized, "Authentication required")
			return
		}

		var artist Artist
		if err := FindArtistByID(ctx, app.DB, artistID, &artist); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Artist not found")
			return
		}
		if artist.CreatorID != currentUserID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the artist creator can modify albums")
			return
		}

		var album ArtistAlbum
		if err := FindArtistAlbumByID(ctx, app.DB, artistID, albumID, &album); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Album not found")
			return
		}

		pullUpdate := map[string]any{"$pull": map[string]any{"songs": songID}}
		if err := UpdateArtistAlbumSongs(ctx, app.DB, artistID, albumID, pullUpdate); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, ErrDatabase.Error())
			return
		}
		if _, err := app.DB.UpdateOne(ctx, config.Collections.AlbumsCollection,
			map[string]any{"albumid": albumID, "artistid": artistID}, pullUpdate); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to update music album")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{"message": "Song removed from album", "songid": songID})
	}
}
