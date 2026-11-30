package ports

import (
	"context"
	"time"

	"github.com/bloodlink/backend/internal/modules/notificaciones/domain"
)

type VerificacionCaducidadResponse struct {
	TotalDetectadas          int                       `json:"totalDetectadas"`
	UnidadesMarcadasVencidas int                       `json:"unidadesMarcadasVencidas"`
	AlertasPublicadas        int                       `json:"alertasPublicadas"`
	Unidades                 []domain.UnidadPorCaducar `json:"unidades"`
	EjecutadoEn              string                    `json:"ejecutadoEn"`
}

// INotificacionService defines the inbound port for MS-Notificaciones.
type INotificacionService interface {
	RegistrarSuscripcionesEventos()
	ListarNotificaciones(ctx context.Context, canal string, limit int) ([]domain.Notificacion, error)
	EjecutarJobVerificacionCaducidad(ctx context.Context) (*VerificacionCaducidadResponse, error)
}

// INotificacionRepository defines the outbound persistence port for notifications and alerts.
type INotificacionRepository interface {
	GuardarNotificacion(ctx context.Context, n *domain.Notificacion) error
	ListarNotificaciones(ctx context.Context, canal string, limit int) ([]domain.Notificacion, error)
	BuscarDonantesCompatibles(ctx context.Context, tipoSangre, factorRh string) ([]domain.DonanteConvocable, error)
	BuscarUnidadesProximasACaducar7Dias(ctx context.Context) ([]domain.UnidadPorCaducar, error)
	MarcarUnidadComoCaducadaConAuditoria(ctx context.Context, unidadID, detalle string) (bool, error)
	ExisteAlertaCaducidad(ctx context.Context, unidadID, severidad string, desde *time.Time) (bool, error)
}
