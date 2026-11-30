package database

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"log/slog"
	"time"

	"github.com/bloodlink/backend/internal/config"
	"github.com/bloodlink/backend/internal/models"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func InitPostgres(cfg *config.Config) (*gorm.DB, error) {
	db, err := gorm.Open(postgres.Open(cfg.DSN()), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Warn),
	})
	if err != nil {
		return nil, fmt.Errorf("error conectando a PostgreSQL: %w", err)
	}

	sqlDB, err := db.DB()
	if err != nil {
		return nil, fmt.Errorf("error obteniendo sql.DB: %w", err)
	}

	maxOpen := cfg.DBMaxOpenConns
	if maxOpen <= 0 || maxOpen > 40 {
		maxOpen = 20
	}
	sqlDB.SetMaxOpenConns(maxOpen)
	sqlDB.SetMaxIdleConns(cfg.DBMaxIdleConns)
	sqlDB.SetConnMaxLifetime(time.Duration(cfg.DBConnMaxLifetimeM) * time.Minute)

	if err := AutoMigrateAndSeed(db, cfg.AESKeyHex); err != nil {
		return nil, err
	}

	return db, nil
}

func AutoMigrateAndSeed(db *gorm.DB, aesKeyHex string) error {
	if err := db.AutoMigrate(
		&models.BancoSangreORM{},
		&models.UsuarioPersonalORM{},
		&models.UnidadSangreORM{},
		&models.SolicitudEmergenciaORM{},
		&models.SolicitudUnidadORM{},
		&models.DonanteORM{},
		&models.AuditLogORM{},
		&models.NotificacionLogORM{},
	); err != nil {
		return fmt.Errorf("error en AutoMigrate: %w", err)
	}

	return SeedDatabase(db, aesKeyHex)
}

func zonaHorariaPeru() *time.Location {
	loc, err := time.LoadLocation("America/Lima")
	if err != nil {
		return time.FixedZone("PET", -5*3600)
	}
	return loc
}

type unitSeedSpec struct {
	ID         string
	Barcode    string
	BancoID    string
	Tipo       string
	Rh         string
	Volumen    int
	Origen     string
	DaysToExp  int
	Estado     string
	SolID      string
	DaysAgoEvt int
}

type emergencySeedSpec struct {
	ID               string
	HospitalOrigenID string
	CoordsOrigen     string
	Tipo             string
	Rh               string
	Cantidad         int
	Urgencia         string
	Estado           string
	OrigenAsignacion string
	BancoAsignadoID  string
	DistanciaKm      float64
	TiempoMin        int
	DaysAgo          int
	HoursOffset      int
	MotivoCancel     string
}

func SeedDatabase(db *gorm.DB, aesKeyHex string) error {
	loc := zonaHorariaPeru()
	nowPeru := time.Now().In(loc)
	hoyPeru := time.Date(nowPeru.Year(), nowPeru.Month(), nowPeru.Day(), 0, 0, 0, 0, loc)

	// 1. Bancos de Sangre en Piura (4 instituciones)
	bancos := []models.BancoSangreORM{
		{
			ID:              "HOSP-MINSA-01",
			Nombre:          "Hospital de la Amistad Perú-Corea Santa Rosa II-2",
			Direccion:       "Av. Grau con Av. Chulucanas s/n, Veintiséis de Octubre, Piura",
			Latitud:         -5.18377,
			Longitud:        -80.66561,
			Coordenadas:     "-5.18377,-80.66561",
			Jurisdiccion:    "Piura Oeste",
			TipoInstitucion: "MINSA",
			EsLegacySoap:    false,
		},
		{
			ID:              "HOSP-ESSALUD-04",
			Nombre:          "Hospital Regional José Cayetano Heredia",
			Direccion:       "Av. Independencia s/n, Urb. Miraflores, Castilla, Piura",
			Latitud:         -5.18673,
			Longitud:        -80.62260,
			Coordenadas:     "-5.18673,-80.62260",
			Jurisdiccion:    "Castilla",
			TipoInstitucion: "EsSalud",
			EsLegacySoap:    true,
		},
		{
			ID:              "HOSP-MINSA-02",
			Nombre:          "Hospital de Apoyo II-2 Sullana",
			Direccion:       "Av. José de Lama / Sector Nuevo Sullana, Sullana",
			Latitud:         -4.90639,
			Longitud:        -80.72528,
			Coordenadas:     "-4.90639,-80.72528",
			Jurisdiccion:    "Sullana",
			TipoInstitucion: "MINSA",
			EsLegacySoap:    false,
		},
		{
			ID:              "CLIN-PRIV-01",
			Nombre:          "Clínica Miraflores (Auna Piura)",
			Direccion:       "Calle Las Dalias A-12, Urb. Miraflores, Castilla, Piura",
			Latitud:         -5.19435,
			Longitud:        -80.62269,
			Coordenadas:     "-5.19435,-80.62269",
			Jurisdiccion:    "Castilla",
			TipoInstitucion: "Privada",
			EsLegacySoap:    false,
		},
	}

	coordsByHospital := make(map[string]string, len(bancos))
	for _, b := range bancos {
		coordsByHospital[b.ID] = b.Coordenadas
		var count int64
		db.Model(&models.BancoSangreORM{}).Where("id = ?", b.ID).Count(&count)
		if count == 0 {
			if err := db.Create(&b).Error; err != nil {
				return fmt.Errorf("error insertando banco %s: %w", b.ID, err)
			}
		} else {
			if err := db.Model(&models.BancoSangreORM{}).Where("id = ?", b.ID).Updates(map[string]any{
				"nombre":           b.Nombre,
				"direccion":        b.Direccion,
				"latitud":          b.Latitud,
				"longitud":         b.Longitud,
				"coordenadas":      b.Coordenadas,
				"jurisdiccion":     b.Jurisdiccion,
				"tipo_institucion": b.TipoInstitucion,
				"es_legacy_soap":   b.EsLegacySoap,
			}).Error; err != nil {
				return fmt.Errorf("error actualizando banco %s: %w", b.ID, err)
			}
		}
	}

	// 2. Usuarios Demo intactos (RF-11)
	seedUsers := []struct {
		ID       uint
		Nombre   string
		Doc      string
		Email    string
		Password string
		Rol      string
		Hospital string
	}{
		{
			ID:       12,
			Nombre:   "Dr. Carlos Mendoza",
			Doc:      "41258963",
			Email:    "medico@bloodlink.gob.pe",
			Password: "Medico123!",
			Rol:      "MEDICO",
			Hospital: "HOSP-MINSA-01",
		},
		{
			ID:       13,
			Nombre:   "Lic. María Torres",
			Doc:      "43896512",
			Email:    "banco@bloodlink.gob.pe",
			Password: "Banco123!",
			Rol:      "PERSONAL_BANCO",
			Hospital: "HOSP-MINSA-01",
		},
		{
			ID:       14,
			Nombre:   "Mg. Roberto Paredes",
			Doc:      "40125874",
			Email:    "coordinador@bloodlink.gob.pe",
			Password: "Coord123!",
			Rol:      "COORDINADOR",
			Hospital: "HOSP-MINSA-01",
		},
	}

	for _, u := range seedUsers {
		var count int64
		db.Model(&models.UsuarioPersonalORM{}).Where("email = ?", u.Email).Count(&count)
		if count == 0 {
			hash, _ := bcrypt.GenerateFromPassword([]byte(u.Password), bcrypt.DefaultCost)
			userORM := models.UsuarioPersonalORM{
				ID:                 u.ID,
				NombreCompleto:     u.Nombre,
				DocumentoIdentidad: u.Doc,
				Email:              u.Email,
				PasswordHash:       string(hash),
				Rol:                u.Rol,
				HospitalID:         u.Hospital,
			}
			if err := db.Create(&userORM).Error; err != nil {
				return fmt.Errorf("error insertando usuario %s: %w", u.Email, err)
			}
		}
	}

	// 3. Solicitudes de Emergencia (20 registros en los últimos 14 días)
	emergencies := []emergencySeedSpec{
		// 5 Reservadas (vinculadas a las 8 unidades Reservada)
		{"SOL-2026-0001", "HOSP-MINSA-01", coordsByHospital["HOSP-MINSA-01"], "O", "+", 2, "ALTA_VITAL", "Reservada", "RED_EXTERNA", "HOSP-ESSALUD-04", 4.78, 12, 0, 14, ""},
		{"SOL-2026-0002", "HOSP-MINSA-02", coordsByHospital["HOSP-MINSA-02"], "A", "+", 2, "ALTA_VITAL", "Reservada", "LOCAL", "HOSP-MINSA-02", 0, 0, 0, 10, ""},
		{"SOL-2026-0003", "CLIN-PRIV-01", coordsByHospital["CLIN-PRIV-01"], "O", "-", 1, "ALTA_VITAL", "Reservada", "LOCAL", "CLIN-PRIV-01", 0, 0, 1, 16, ""},
		{"SOL-2026-0004", "HOSP-ESSALUD-04", coordsByHospital["HOSP-ESSALUD-04"], "B", "+", 2, "MEDIA", "Reservada", "LOCAL", "HOSP-ESSALUD-04", 0, 0, 1, 9, ""},
		{"SOL-2026-0005", "HOSP-MINSA-01", coordsByHospital["HOSP-MINSA-01"], "A", "-", 1, "MEDIA", "Reservada", "LOCAL", "HOSP-MINSA-01", 0, 0, 2, 11, ""},

		// 3 En Espera de Donantes (grupos escasos / stock crítico)
		{"SOL-2026-0006", "HOSP-MINSA-01", coordsByHospital["HOSP-MINSA-01"], "AB", "-", 2, "ALTA_VITAL", "En Espera de Donantes", "NINGUNO", "", 0, 0, 0, 8, ""},
		{"SOL-2026-0007", "HOSP-MINSA-02", coordsByHospital["HOSP-MINSA-02"], "AB", "-", 1, "ALTA_VITAL", "En Espera de Donantes", "NINGUNO", "", 0, 0, 1, 15, ""},
		{"SOL-2026-0008", "CLIN-PRIV-01", coordsByHospital["CLIN-PRIV-01"], "B", "-", 2, "MEDIA", "En Espera de Donantes", "NINGUNO", "", 0, 0, 2, 17, ""},

		// 8 Atendidas (vinculadas a las 8 unidades Transfundida)
		{"SOL-2026-0009", "HOSP-MINSA-01", coordsByHospital["HOSP-MINSA-01"], "O", "+", 1, "ALTA_VITAL", "Atendida", "RED_EXTERNA", "HOSP-ESSALUD-04", 4.78, 12, 3, 18, ""},
		{"SOL-2026-0010", "HOSP-ESSALUD-04", coordsByHospital["HOSP-ESSALUD-04"], "A", "+", 1, "MEDIA", "Atendida", "LOCAL", "HOSP-ESSALUD-04", 0, 0, 4, 11, ""},
		{"SOL-2026-0011", "HOSP-MINSA-02", coordsByHospital["HOSP-MINSA-02"], "O", "+", 1, "ALTA_VITAL", "Atendida", "LOCAL", "HOSP-MINSA-02", 0, 0, 5, 16, ""},
		{"SOL-2026-0012", "CLIN-PRIV-01", coordsByHospital["CLIN-PRIV-01"], "O", "-", 1, "ALTA_VITAL", "Atendida", "LOCAL", "CLIN-PRIV-01", 0, 0, 6, 9, ""},
		{"SOL-2026-0013", "HOSP-MINSA-01", coordsByHospital["HOSP-MINSA-01"], "B", "+", 1, "MEDIA", "Atendida", "LOCAL", "HOSP-MINSA-01", 0, 0, 7, 14, ""},
		{"SOL-2026-0014", "HOSP-ESSALUD-04", coordsByHospital["HOSP-ESSALUD-04"], "AB", "+", 1, "MEDIA", "Atendida", "LOCAL", "HOSP-ESSALUD-04", 0, 0, 9, 10, ""},
		{"SOL-2026-0015", "HOSP-MINSA-02", coordsByHospital["HOSP-MINSA-02"], "A", "-", 1, "ALTA_VITAL", "Atendida", "RED_EXTERNA", "HOSP-MINSA-01", 31.4, 38, 10, 19, ""},
		{"SOL-2026-0016", "CLIN-PRIV-01", coordsByHospital["CLIN-PRIV-01"], "A", "+", 1, "MEDIA", "Atendida", "LOCAL", "CLIN-PRIV-01", 0, 0, 12, 13, ""},

		// 4 Canceladas
		{"SOL-2026-0017", "HOSP-MINSA-01", coordsByHospital["HOSP-MINSA-01"], "A", "-", 1, "MEDIA", "Cancelada", "LOCAL", "HOSP-MINSA-01", 0, 0, 8, 12, "Paciente estabilizado sin requerimiento transfusional."},
		{"SOL-2026-0018", "HOSP-ESSALUD-04", coordsByHospital["HOSP-ESSALUD-04"], "O", "+", 2, "MEDIA", "Cancelada", "LOCAL", "HOSP-ESSALUD-04", 0, 0, 11, 15, "Cirugía reprogramada por evaluación preoperatoria."},
		{"SOL-2026-0019", "HOSP-MINSA-02", coordsByHospital["HOSP-MINSA-02"], "B", "+", 1, "ALTA_VITAL", "Cancelada", "LOCAL", "HOSP-MINSA-02", 0, 0, 12, 8, "Paciente trasladado a unidad especializada externa."},
		{"SOL-2026-0020", "CLIN-PRIV-01", coordsByHospital["CLIN-PRIV-01"], "O", "-", 1, "MEDIA", "Cancelada", "LOCAL", "CLIN-PRIV-01", 0, 0, 13, 17, "Requerimiento cubierto mediante reposición familiar directa."},
	}

	for _, e := range emergencies {
		var count int64
		db.Model(&models.SolicitudEmergenciaORM{}).Where("id = ?", e.ID).Count(&count)
		if count == 0 {
			fecha := hoyPeru.AddDate(0, 0, -e.DaysAgo).Add(time.Duration(e.HoursOffset) * time.Hour)
			solORM := models.SolicitudEmergenciaORM{
				ID:                        e.ID,
				FechaHora:                 fecha,
				HospitalOrigenID:          e.HospitalOrigenID,
				CoordenadasOrigen:         e.CoordsOrigen,
				MedicoID:                  12,
				TipoSangreReq:             e.Tipo,
				FactorRhReq:               e.Rh,
				CantidadReq:               e.Cantidad,
				Urgencia:                  e.Urgencia,
				EstadoSolicitud:           e.Estado,
				OrigenAsignacion:          e.OrigenAsignacion,
				BancoAsignadoID:           e.BancoAsignadoID,
				DistanciaKm:               e.DistanciaKm,
				TiempoEstimadoMin:         e.TiempoMin,
				TiempoRespuestaMatchingMs: 14,
				FallbackJurisdiccionUsado: false,
				MotivoCancelacion:         e.MotivoCancel,
				CreatedAt:                 fecha,
				UpdatedAt:                 fecha,
			}
			if err := db.Create(&solORM).Error; err != nil {
				return fmt.Errorf("error insertando solicitud %s: %w", e.ID, err)
			}
		}
	}

	// 4. Unidades de Sangre (50 unidades: 30 Disponible [24 vigentes, 4 por vencer, 2 vencidas aún en Disponible], 8 Reservada, 8 Transfundida, 4 Caducada)
	units := []unitSeedSpec{
		// --- 24 Disponibles vigentes (15 a 38 días) ---
		// Hospital Santa Rosa (HOSP-MINSA-01) — mantiene O+ en 0 para demostrar derivación en red externa
		{"UND-2026-0101", "BL-MINSA01-20260101", "HOSP-MINSA-01", "A", "-", 450, "DONACION_VOLUNTARIA", 25, "Disponible", "SOL-2026-0017", 8},
		{"UND-2026-0102", "BL-MINSA01-20260102", "HOSP-MINSA-01", "A", "-", 450, "CAMPANA_REGIONAL_MINSA", 29, "Disponible", "", 13},
		{"UND-2026-0103", "BL-MINSA01-20260103", "HOSP-MINSA-01", "A", "+", 450, "DONACION_VOLUNTARIA", 33, "Disponible", "", 9},
		{"UND-2026-0104", "BL-MINSA01-20260104", "HOSP-MINSA-01", "B", "+", 460, "REPOSICION_FAMILIAR", 21, "Disponible", "", 21},
		{"UND-2026-0105", "BL-MINSA01-20260105", "HOSP-MINSA-01", "B", "+", 450, "DONACION_VOLUNTARIA", 24, "Disponible", "", 18},
		{"UND-2026-0108", "BL-MINSA01-20260108", "HOSP-MINSA-01", "AB", "+", 450, "CAMPANA_REGIONAL_MINSA", 27, "Disponible", "", 15},

		// Hospital Cayetano Heredia (HOSP-ESSALUD-04)
		{"UND-2026-0401", "BL-ESSALUD04-20260401", "HOSP-ESSALUD-04", "O", "+", 450, "DONACION_VOLUNTARIA", 31, "Disponible", "SOL-2026-0018", 11},
		{"UND-2026-0402", "BL-ESSALUD04-20260402", "HOSP-ESSALUD-04", "O", "+", 450, "CAMPANA_REGIONAL_MINSA", 34, "Disponible", "", 8},
		{"UND-2026-0403", "BL-ESSALUD04-20260403", "HOSP-ESSALUD-04", "O", "+", 450, "DONACION_VOLUNTARIA", 36, "Disponible", "", 6},
		{"UND-2026-0404", "BL-ESSALUD04-20260404", "HOSP-ESSALUD-04", "O", "+", 460, "REPOSICION_FAMILIAR", 28, "Disponible", "", 14},
		{"UND-2026-0405", "BL-ESSALUD04-20260405", "HOSP-ESSALUD-04", "O", "+", 450, "DONACION_VOLUNTARIA", 23, "Disponible", "", 19},
		{"UND-2026-0406", "BL-ESSALUD04-20260406", "HOSP-ESSALUD-04", "A", "+", 450, "DONACION_VOLUNTARIA", 26, "Disponible", "", 16},
		{"UND-2026-0407", "BL-ESSALUD04-20260407", "HOSP-ESSALUD-04", "B", "-", 450, "CAMPANA_REGIONAL_MINSA", 19, "Disponible", "", 23},
		{"UND-2026-0408", "BL-ESSALUD04-20260408", "HOSP-ESSALUD-04", "AB", "+", 450, "DONACION_VOLUNTARIA", 22, "Disponible", "", 20},

		// Hospital de Apoyo Sullana (HOSP-MINSA-02)
		{"UND-2026-0201", "BL-MINSA02-20260201", "HOSP-MINSA-02", "O", "+", 450, "CAMPANA_REGIONAL_MINSA", 35, "Disponible", "", 7},
		{"UND-2026-0202", "BL-MINSA02-20260202", "HOSP-MINSA-02", "O", "+", 450, "DONACION_VOLUNTARIA", 32, "Disponible", "", 10},
		{"UND-2026-0203", "BL-MINSA02-20260203", "HOSP-MINSA-02", "O", "+", 470, "REPOSICION_FAMILIAR", 30, "Disponible", "", 12},
		{"UND-2026-0204", "BL-MINSA02-20260204", "HOSP-MINSA-02", "A", "+", 450, "DONACION_VOLUNTARIA", 20, "Disponible", "", 22},
		{"UND-2026-0205", "BL-MINSA02-20260205", "HOSP-MINSA-02", "B", "+", 450, "CAMPANA_REGIONAL_MINSA", 17, "Disponible", "", 25},
		{"UND-2026-0206", "BL-MINSA02-20260206", "HOSP-MINSA-02", "O", "-", 450, "DONACION_VOLUNTARIA", 27, "Disponible", "", 15},

		// Clínica Miraflores (CLIN-PRIV-01)
		{"UND-2026-0301", "BL-CLIN01-20260301", "CLIN-PRIV-01", "A", "+", 450, "REPOSICION_FAMILIAR", 28, "Disponible", "", 14},
		{"UND-2026-0302", "BL-CLIN01-20260302", "CLIN-PRIV-01", "A", "+", 450, "DONACION_VOLUNTARIA", 38, "Disponible", "", 4},
		{"UND-2026-0303", "BL-CLIN01-20260303", "CLIN-PRIV-01", "O", "-", 450, "DONACION_VOLUNTARIA", 16, "Disponible", "", 26},
		{"UND-2026-0304", "BL-CLIN01-20260304", "CLIN-PRIV-01", "O", "+", 450, "REPOSICION_FAMILIAR", 24, "Disponible", "", 18},

		// --- 4 Disponibles próximas a vencer (2 a 6 días restantes) ---
		{"UND-2026-0106", "BL-MINSA01-20260106", "HOSP-MINSA-01", "O", "-", 450, "DONACION_VOLUNTARIA", 2, "Disponible", "", 40},
		{"UND-2026-0107", "BL-MINSA01-20260107", "HOSP-MINSA-01", "O", "-", 450, "CAMPANA_REGIONAL_MINSA", 5, "Disponible", "", 37},
		{"UND-2026-0409", "BL-ESSALUD04-20260409", "HOSP-ESSALUD-04", "A", "+", 450, "DONACION_VOLUNTARIA", 3, "Disponible", "", 39},
		{"UND-2026-0207", "BL-MINSA02-20260207", "HOSP-MINSA-02", "B", "+", 450, "REPOSICION_FAMILIAR", 6, "Disponible", "", 36},

		// --- 2 Disponibles ya vencidas (para demostrar transición automática en "Revisar vencimientos") ---
		{"UND-2026-0109", "BL-MINSA01-20260109", "HOSP-MINSA-01", "A", "+", 450, "DONACION_VOLUNTARIA", -2, "Disponible", "", 44},
		{"UND-2026-0305", "BL-CLIN01-20260305", "CLIN-PRIV-01", "B", "-", 450, "REPOSICION_FAMILIAR", -4, "Disponible", "", 46},

		// --- 8 Unidades Reservadas (asignadas a SOL-2026-0001..0005) ---
		{"UND-2026-0410", "BL-ESSALUD04-20260410", "HOSP-ESSALUD-04", "O", "+", 450, "DONACION_VOLUNTARIA", 20, "Reservada", "SOL-2026-0001", 0},
		{"UND-2026-0411", "BL-ESSALUD04-20260411", "HOSP-ESSALUD-04", "O", "+", 450, "CAMPANA_REGIONAL_MINSA", 22, "Reservada", "SOL-2026-0001", 0},
		{"UND-2026-0208", "BL-MINSA02-20260208", "HOSP-MINSA-02", "A", "+", 450, "DONACION_VOLUNTARIA", 19, "Reservada", "SOL-2026-0002", 0},
		{"UND-2026-0209", "BL-MINSA02-20260209", "HOSP-MINSA-02", "A", "+", 460, "REPOSICION_FAMILIAR", 25, "Reservada", "SOL-2026-0002", 0},
		{"UND-2026-0306", "BL-CLIN01-20260306", "CLIN-PRIV-01", "O", "-", 450, "DONACION_VOLUNTARIA", 14, "Reservada", "SOL-2026-0003", 1},
		{"UND-2026-0412", "BL-ESSALUD04-20260412", "HOSP-ESSALUD-04", "B", "+", 450, "DONACION_VOLUNTARIA", 18, "Reservada", "SOL-2026-0004", 1},
		{"UND-2026-0413", "BL-ESSALUD04-20260413", "HOSP-ESSALUD-04", "B", "+", 450, "CAMPANA_REGIONAL_MINSA", 26, "Reservada", "SOL-2026-0004", 1},
		{"UND-2026-0110", "BL-MINSA01-20260110", "HOSP-MINSA-01", "A", "-", 450, "DONACION_VOLUNTARIA", 15, "Reservada", "SOL-2026-0005", 2},

		// --- 8 Unidades Transfundidas (asignadas a SOL-2026-0009..0016) ---
		{"UND-2026-0414", "BL-ESSALUD04-20260414", "HOSP-ESSALUD-04", "O", "+", 450, "DONACION_VOLUNTARIA", 12, "Transfundida", "SOL-2026-0009", 3},
		{"UND-2026-0415", "BL-ESSALUD04-20260415", "HOSP-ESSALUD-04", "A", "+", 450, "REPOSICION_FAMILIAR", 14, "Transfundida", "SOL-2026-0010", 4},
		{"UND-2026-0210", "BL-MINSA02-20260210", "HOSP-MINSA-02", "O", "+", 450, "CAMPANA_REGIONAL_MINSA", 15, "Transfundida", "SOL-2026-0011", 5},
		{"UND-2026-0307", "BL-CLIN01-20260307", "CLIN-PRIV-01", "O", "-", 450, "DONACION_VOLUNTARIA", 10, "Transfundida", "SOL-2026-0012", 6},
		{"UND-2026-0111", "BL-MINSA01-20260111", "HOSP-MINSA-01", "B", "+", 450, "DONACION_VOLUNTARIA", 16, "Transfundida", "SOL-2026-0013", 7},
		{"UND-2026-0416", "BL-ESSALUD04-20260416", "HOSP-ESSALUD-04", "AB", "+", 450, "DONACION_VOLUNTARIA", 11, "Transfundida", "SOL-2026-0014", 9},
		{"UND-2026-0112", "BL-MINSA01-20260112", "HOSP-MINSA-01", "A", "-", 450, "CAMPANA_REGIONAL_MINSA", 9, "Transfundida", "SOL-2026-0015", 10},
		{"UND-2026-0308", "BL-CLIN01-20260308", "CLIN-PRIV-01", "A", "+", 450, "REPOSICION_FAMILIAR", 8, "Transfundida", "SOL-2026-0016", 12},

		// --- 4 Unidades ya Caducadas ---
		{"UND-2026-0113", "BL-MINSA01-20260113", "HOSP-MINSA-01", "O", "+", 450, "DONACION_VOLUNTARIA", -6, "Caducada", "", 6},
		{"UND-2026-0417", "BL-ESSALUD04-20260417", "HOSP-ESSALUD-04", "A", "-", 450, "CAMPANA_REGIONAL_MINSA", -9, "Caducada", "", 9},
		{"UND-2026-0211", "BL-MINSA02-20260211", "HOSP-MINSA-02", "B", "+", 450, "DONACION_VOLUNTARIA", -11, "Caducada", "", 11},
		{"UND-2026-0309", "BL-CLIN01-20260309", "CLIN-PRIV-01", "AB", "+", 450, "REPOSICION_FAMILIAR", -14, "Caducada", "", 14},
	}

	for _, u := range units {
		expDate := hoyPeru.AddDate(0, 0, u.DaysToExp)
		extDate := expDate.AddDate(0, 0, -42)

		var count int64
		db.Model(&models.UnidadSangreORM{}).Where("id = ?", u.ID).Count(&count)
		if count == 0 {
			unitORM := models.UnidadSangreORM{
				ID:              u.ID,
				CodigoBarras:    u.Barcode,
				BancoID:         u.BancoID,
				TipoSangre:      u.Tipo,
				FactorRh:        u.Rh,
				VolumenMl:       u.Volumen,
				Origen:          u.Origen,
				FechaExtraccion: extDate,
				FechaCaducidad:  expDate,
				Estado:          u.Estado,
				CreatedAt:       extDate,
				UpdatedAt:       nowPeru,
			}
			if err := db.Create(&unitORM).Error; err != nil {
				return fmt.Errorf("error insertando unidad %s: %w", u.ID, err)
			}
		}

		// Vincular unidad con su solicitud en solicitud_unidades si es Reservada o Transfundida
		if u.SolID != "" && (u.Estado == "Reservada" || u.Estado == "Transfundida") {
			var linkCount int64
			db.Model(&models.SolicitudUnidadORM{}).
				Where("solicitud_id = ? AND unidad_id = ?", u.SolID, u.ID).
				Count(&linkCount)
			if linkCount == 0 {
				if err := db.Create(&models.SolicitudUnidadORM{
					SolicitudID:  u.SolID,
					UnidadID:     u.ID,
					CodigoBarras: u.Barcode,
				}).Error; err != nil {
					return fmt.Errorf("error vinculando unidad %s con %s: %w", u.ID, u.SolID, err)
				}
			}
		}

		// Auditoría base de ingreso para todas las unidades
		if err := ensureAuditLog(db, models.AuditLogORM{
			Entidad:        "UnidadSangre",
			EntidadID:      u.ID,
			Accion:         "REGISTRO_INGRESO_UNIDAD",
			EstadoAnterior: "NINGUNO",
			EstadoNuevo:    "Disponible",
			UsuarioID:      "13",
			Detalle:        fmt.Sprintf("Unidad %s (%s%s, %d ml) ingresada al banco %s", u.Barcode, u.Tipo, u.Rh, u.Volumen, u.BancoID),
			Timestamp:      extDate.Add(9 * time.Hour),
		}); err != nil {
			return err
		}

		evtTime := hoyPeru.AddDate(0, 0, -u.DaysAgoEvt).Add(11 * time.Hour)
		switch u.Estado {
		case "Disponible":
			if u.SolID != "" {
				if err := ensureAuditLog(db, models.AuditLogORM{
					Entidad:        "UnidadSangre",
					EntidadID:      u.ID,
					Accion:         "RESERVA_AUTOMATICA_MATCHING",
					EstadoAnterior: "Disponible",
					EstadoNuevo:    "Reservada",
					UsuarioID:      "12",
					Detalle:        fmt.Sprintf("Unidad asignada preventivamente a la solicitud %s en %s", u.SolID, u.BancoID),
					Timestamp:      evtTime.Add(-2 * time.Hour),
				}); err != nil {
					return err
				}
				if err := ensureAuditLog(db, models.AuditLogORM{
					Entidad:        "UnidadSangre",
					EntidadID:      u.ID,
					Accion:         "LIBERAR_RESERVA_POR_CANCELACION",
					EstadoAnterior: "Reservada",
					EstadoNuevo:    "Disponible",
					UsuarioID:      "13",
					Detalle:        fmt.Sprintf("Unidad liberada automáticamente tras cancelación de la solicitud %s", u.SolID),
					Timestamp:      evtTime,
				}); err != nil {
					return err
				}
			}
		case "Reservada":
			if err := ensureAuditLog(db, models.AuditLogORM{
				Entidad:        "UnidadSangre",
				EntidadID:      u.ID,
				Accion:         "RESERVA_AUTOMATICA_MATCHING",
				EstadoAnterior: "Disponible",
				EstadoNuevo:    "Reservada",
				UsuarioID:      "12",
				Detalle:        fmt.Sprintf("Unidad reservada para atención de la solicitud %s en %s", u.SolID, u.BancoID),
				Timestamp:      evtTime,
			}); err != nil {
				return err
			}
		case "Transfundida":
			if err := ensureAuditLog(db, models.AuditLogORM{
				Entidad:        "UnidadSangre",
				EntidadID:      u.ID,
				Accion:         "RESERVA_AUTOMATICA_MATCHING",
				EstadoAnterior: "Disponible",
				EstadoNuevo:    "Reservada",
				UsuarioID:      "12",
				Detalle:        fmt.Sprintf("Unidad reservada para atención de la solicitud %s en %s", u.SolID, u.BancoID),
				Timestamp:      evtTime.Add(-3 * time.Hour),
			}); err != nil {
				return err
			}
			if err := ensureAuditLog(db, models.AuditLogORM{
				Entidad:        "UnidadSangre",
				EntidadID:      u.ID,
				Accion:         "CONFIRMAR_TRANSFUSION",
				EstadoAnterior: "Reservada",
				EstadoNuevo:    "Transfundida",
				UsuarioID:      "13",
				Detalle:        fmt.Sprintf("Transfusión confirmada para la solicitud %s", u.SolID),
				Timestamp:      evtTime,
			}); err != nil {
				return err
			}
		case "Caducada":
			if err := ensureAuditLog(db, models.AuditLogORM{
				Entidad:        "UnidadSangre",
				EntidadID:      u.ID,
				Accion:         "VENCIMIENTO_AUTOMATICO_UNIDAD",
				EstadoAnterior: "Disponible",
				EstadoNuevo:    "Caducada",
				UsuarioID:      "SYSTEM_EXPIRATION",
				Detalle:        fmt.Sprintf("Unidad %s marcada automáticamente como vencida al superar su fecha de caducidad (%s)", u.Barcode, expDate.Format("2006-01-02")),
				Timestamp:      expDate.Add(24 * time.Hour),
			}); err != nil {
				return err
			}
		}
	}

	// 5. Donantes Voluntarios (18 registros cifrados con AES-256-GCM, idempotentes por ID y DNIHash)
	seedDonors := []struct {
		ID      string
		DNI     string
		Nombre  string
		Cel     string
		Correo  string
		Tipo    string
		Rh      string
		Banco   string
		DaysAgo int
	}{
		{"DON-2026-4401", "71234567", "MARIA FERNANDA QUISPE ROJAS", "+51987654321", "mquispe@ciudadano.pe", "O", "+", "HOSP-MINSA-01", 28},
		{"DON-2026-4402", "72345678", "LUIS ALBERTO VARGAS SEMINARIO", "+51912345678", "lvargas@ciudadano.pe", "AB", "-", "HOSP-MINSA-01", 26},
		{"DON-2026-4403", "45678901", "ANA LUCIA CASTILLO CHUNGA", "+51945112233", "acastillo@ciudadano.pe", "O", "-", "HOSP-ESSALUD-04", 24},
		{"DON-2026-4404", "48901234", "JORGE EDUARDO PALACIOS MERINO", "+51966778899", "jpalacios@ciudadano.pe", "A", "+", "HOSP-MINSA-02", 22},
		{"DON-2026-4405", "70112233", "CARMEN ROSA CORDOVA ESPINOZA", "+51955443322", "ccordova@ciudadano.pe", "B", "+", "CLIN-PRIV-01", 21},
		{"DON-2026-4406", "41928374", "CARLOS ALBERTO MENDOZA FLORES", "+51974123654", "cmendoza.don@ciudadano.pe", "O", "+", "HOSP-ESSALUD-04", 19},
		{"DON-2026-4407", "73849201", "VALERIA SOFIA CHAVEZ TORRES", "+51981234987", "vchavez@ciudadano.pe", "O", "-", "HOSP-MINSA-01", 18},
		{"DON-2026-4408", "44556677", "DIEGO ALEJANDRO RAMIREZ CRUZ", "+51932145698", "dramirez@ciudadano.pe", "A", "-", "HOSP-MINSA-01", 16},
		{"DON-2026-4409", "75647382", "FIORELLA NICOLE SALAZAR NAVARRO", "+51965432189", "fsalazar@ciudadano.pe", "B", "-", "CLIN-PRIV-01", 15},
		{"DON-2026-4410", "46192837", "MIGUEL ANGEL MORALES GUERRERO", "+51948576123", "mmorales@ciudadano.pe", "AB", "+", "HOSP-ESSALUD-04", 13},
		{"DON-2026-4411", "74125896", "CAMILA ANDREA PAREDES DELGADO", "+51971829345", "cparedes@ciudadano.pe", "O", "+", "HOSP-MINSA-02", 12},
		{"DON-2026-4412", "42738495", "RODRIGO SEBASTIAN SILVA RIOS", "+51993847561", "rsilva@ciudadano.pe", "A", "+", "CLIN-PRIV-01", 10},
		{"DON-2026-4413", "76985412", "PAOLA ALEXANDRA CARRASCO HUAMAN", "+51984756120", "pcarrasco@ciudadano.pe", "O", "-", "HOSP-MINSA-02", 9},
		{"DON-2026-4414", "43219876", "FERNANDO JAVIER ESPINOZA QUISPE", "+51961728394", "fespinoza@ciudadano.pe", "B", "+", "HOSP-ESSALUD-04", 7},
		{"DON-2026-4415", "77418529", "LUCIA FERNANDA TORRES ROJAS", "+51952837461", "ltorres@ciudadano.pe", "AB", "-", "HOSP-MINSA-01", 6},
		{"DON-2026-4416", "47852369", "ANDRES FELIPE FLORES VARGAS", "+51979134682", "aflores@ciudadano.pe", "A", "-", "HOSP-MINSA-02", 4},
		{"DON-2026-4417", "78529631", "GABRIELA LUCERO SANCHEZ CASTILLO", "+51963852741", "gsanchez@ciudadano.pe", "B", "-", "CLIN-PRIV-01", 3},
		{"DON-2026-4418", "49632587", "RICARDO ENRIQUE MERINO CORDOVA", "+51988451236", "rmerino@ciudadano.pe", "O", "+", "HOSP-MINSA-01", 1},
	}

	for _, d := range seedDonors {
		hashBytes := sha256.Sum256([]byte(d.DNI))
		dniHash := hex.EncodeToString(hashBytes[:])

		var count int64
		db.Model(&models.DonanteORM{}).Where("id = ? OR dni_hash = ?", d.ID, dniHash).Count(&count)
		if count == 0 {
			dniEnc, err := encryptAESGCMHelper(aesKeyHex, d.DNI)
			if err != nil {
				return err
			}
			celEnc, err := encryptAESGCMHelper(aesKeyHex, d.Cel)
			if err != nil {
				return err
			}
			regDate := hoyPeru.AddDate(0, 0, -d.DaysAgo).Add(10 * time.Hour)
			donORM := models.DonanteORM{
				ID:                      d.ID,
				DNICifrado:              dniEnc,
				DNIHash:                 dniHash,
				NombreCompleto:          d.Nombre,
				CelularCifrado:          celEnc,
				Correo:                  d.Correo,
				TipoSangre:              d.Tipo,
				FactorRh:                d.Rh,
				BancoPreferidoID:        d.Banco,
				ValidadoReniec:          true,
				HabilitadoConvocatorias: true,
				Activo:                  true,
				FechaRegistro:           regDate,
				UpdatedAt:               regDate,
			}
			if err := db.Create(&donORM).Error; err != nil {
				return fmt.Errorf("error insertando donante %s: %w", d.ID, err)
			}
		}
	}

	// 6. Notificaciones iniciales variadas (18 registros, solo si la tabla está vacía)
	var totalNotifs int64
	db.Model(&models.NotificacionLogORM{}).Count(&totalNotifs)
	if totalNotifs == 0 {
		seedNotifs := []struct {
			Evento       string
			Canal        string
			Destinatario string
			Mensaje      string
			HoursAgo     int
		}{
			{"EmergenciaReservada", "ALERTA_PANEL", "DESPACHO:HOSP-ESSALUD-04->HOSP-MINSA-01", "Emergencia SOL-2026-0001 atendida (RED_EXTERNA): 2 unidades O+ reservadas en HOSP-ESSALUD-04 para HOSP-MINSA-01", 2},
			{"StockCriticoDetectado", "ALERTA_PANEL", "COORDINACION_REGIONAL_PIURA", "STOCK CRÍTICO DETECTADO para grupo AB- (Solicitud SOL-2026-0006). Activando convocatoria automática de donantes voluntarios.", 3},
			{"StockCriticoDetectado", "SMS", "Luis Alberto Vargas Seminario (DON-2026-4402)", "[MINSA BloodLink] Estimado(a) Luis Alberto Vargas Seminario, requerimos donación urgente de sangre AB- en HOSP-MINSA-01. Acérquese con su DNI.", 3},
			{"StockCriticoDetectado", "EMAIL", "lvargas@ciudadano.pe", "[MINSA BloodLink] Estimado(a) Luis Alberto Vargas Seminario, requerimos donación urgente de sangre AB- en HOSP-MINSA-01. Acérquese con su DNI.", 3},
			{"StockCriticoDetectado", "SMS", "Lucia Fernanda Torres Rojas (DON-2026-4415)", "[MINSA BloodLink] Estimado(a) Lucia Fernanda Torres Rojas, requerimos donación urgente de sangre AB- en HOSP-MINSA-01. Acérquese con su DNI.", 4},
			{"StockCriticoDetectado", "EMAIL", "ltorres@ciudadano.pe", "[MINSA BloodLink] Estimado(a) Lucia Fernanda Torres Rojas, requerimos donación urgente de sangre AB- en HOSP-MINSA-01. Acérquese con su DNI.", 4},
			{"EmergenciaReservada", "ALERTA_PANEL", "DESPACHO:HOSP-MINSA-02->HOSP-MINSA-02", "Emergencia SOL-2026-0002 atendida (LOCAL): 2 unidades A+ reservadas en HOSP-MINSA-02 para HOSP-MINSA-02", 6},
			{"UnidadRegistrada", "ALERTA_PANEL", "BANCO:CLIN-PRIV-01", "Nueva unidad BL-CLIN01-20260302 (A+) ingresada en CLIN-PRIV-01", 12},
			{"EmergenciaReservada", "ALERTA_PANEL", "DESPACHO:CLIN-PRIV-01->CLIN-PRIV-01", "Emergencia SOL-2026-0003 atendida (LOCAL): 1 unidades O- reservadas en CLIN-PRIV-01 para CLIN-PRIV-01", 20},
			{"StockCriticoDetectado", "ALERTA_PANEL", "COORDINACION_REGIONAL_PIURA", "STOCK CRÍTICO DETECTADO para grupo B- (Solicitud SOL-2026-0008). Activando convocatoria automática de donantes voluntarios.", 28},
			{"StockCriticoDetectado", "SMS", "Fiorella Nicole Salazar Navarro (DON-2026-4409)", "[MINSA BloodLink] Estimado(a) Fiorella Nicole Salazar Navarro, requerimos donación urgente de sangre B- en CLIN-PRIV-01. Acérquese con su DNI.", 28},
			{"StockCriticoDetectado", "EMAIL", "fsalazar@ciudadano.pe", "[MINSA BloodLink] Estimado(a) Fiorella Nicole Salazar Navarro, requerimos donación urgente de sangre B- en CLIN-PRIV-01. Acérquese con su DNI.", 28},
			{"EstadoUnidadActualizado", "ALERTA_PANEL", "PANEL_TRAZABILIDAD", "Unidad UND-2026-0414 cambió de estado Reservada a Transfundida", 72},
			{"EstadoUnidadActualizado", "ALERTA_PANEL", "PANEL_TRAZABILIDAD", "Unidad UND-2026-0415 cambió de estado Reservada a Transfundida", 96},
			{"UnidadRegistrada", "ALERTA_PANEL", "BANCO:HOSP-ESSALUD-04", "Nueva unidad BL-ESSALUD04-20260403 (O+) ingresada en HOSP-ESSALUD-04", 120},
			{"SolicitudCancelada", "ALERTA_PANEL", "BANCO:HOSP-MINSA-01", "Solicitud SOL-2026-0017 cancelada. Se liberaron 1 unidades en HOSP-MINSA-01. Motivo: Paciente estabilizado sin requerimiento transfusional.", 168},
			{"EstadoUnidadActualizado", "ALERTA_PANEL", "PANEL_TRAZABILIDAD", "Unidad UND-2026-0113 cambió de estado Disponible a Caducada", 144},
			{"SolicitudCancelada", "ALERTA_PANEL", "BANCO:HOSP-ESSALUD-04", "Solicitud SOL-2026-0018 cancelada. Se liberaron 2 unidades en HOSP-ESSALUD-04. Motivo: Cirugía reprogramada por evaluación preoperatoria.", 210},
		}

		for _, n := range seedNotifs {
			notifORM := models.NotificacionLogORM{
				TipoEvento:   n.Evento,
				Canal:        n.Canal,
				Destinatario: n.Destinatario,
				Mensaje:      n.Mensaje,
				CreatedAt:    nowPeru.Add(-time.Duration(n.HoursAgo) * time.Hour),
			}
			if err := db.Create(&notifORM).Error; err != nil {
				return fmt.Errorf("error insertando notificación seed: %w", err)
			}
		}
	}

	slog.Info("base de datos PostgreSQL migrada y seed enriquecido verificado correctamente")
	return nil
}

func ensureAuditLog(db *gorm.DB, entry models.AuditLogORM) error {
	var count int64
	if err := db.Model(&models.AuditLogORM{}).
		Where("entidad = ? AND entidad_id = ? AND accion = ?", entry.Entidad, entry.EntidadID, entry.Accion).
		Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	return db.Create(&entry).Error
}

func encryptAESGCMHelper(keyHex, plaintext string) (string, error) {
	key, err := hex.DecodeString(keyHex)
	if err != nil || len(key) != 32 {
		key = []byte("0123456789abcdef0123456789abcdef")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ciphertext := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(ciphertext), nil
}
