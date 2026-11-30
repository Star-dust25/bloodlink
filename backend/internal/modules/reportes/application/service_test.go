package application

import (
	"bytes"
	"context"
	"encoding/csv"
	"strings"
	"testing"
	"time"

	"github.com/bloodlink/backend/internal/modules/reportes/domain"
)

type mockReporteRepo struct{}

func (m *mockReporteRepo) ConstruirMetricasDashboard(_ context.Context) (*domain.DashboardMetricas, error) {
	return &domain.DashboardMetricas{
		TotalBancosRed:           4,
		TotalUnidadesDisponibles: 30,
		TiempoPromedioMatchingMs: 42.5,
	}, nil
}

func (m *mockReporteRepo) ObtenerTrazabilidadUnidad(_ context.Context, unidadID string) (*domain.TrazabilidadUnidadReporte, error) {
	if unidadID == "NO-EXISTE" {
		return nil, domain.ErrTrazabilidadUnidadNoEncontrada
	}
	return &domain.TrazabilidadUnidadReporte{
		UnidadID:        unidadID,
		CodigoBarras:    "BL-CLIN01-20260305",
		BancoID:         "CLIN-PRIV-01",
		BancoNombre:     "Clínica Miraflores (Auna Piura)",
		TipoSangre:      "O",
		FactorRh:        "-",
		VolumenMl:       450,
		Origen:          "DONACION_VOLUNTARIA",
		FechaExtraccion: "2026-10-29",
		FechaCaducidad:  "2026-12-10",
		EstadoActual:    "Disponible",
		Historial: []domain.EventoAuditItem{
			{
				ID:             1,
				Entidad:        "UnidadSangre",
				EntidadID:      unidadID,
				Accion:         "REGISTRAR_INGRESO_UNIDAD",
				EstadoAnterior: "NINGUNO",
				EstadoNuevo:    "Disponible",
				UsuarioID:      "SYSTEM_SEED",
				Detalle:        "Ingreso inicial en banco CLIN-PRIV-01 (O-)",
				Timestamp:      time.Now().Add(-3 * time.Hour),
			},
			{
				ID:             2,
				Entidad:        "UnidadSangre",
				EntidadID:      unidadID,
				Accion:         "RESERVA_AUTOMATICA_MATCHING",
				EstadoAnterior: "Disponible",
				EstadoNuevo:    "Reservada",
				UsuarioID:      "12",
				Detalle:        "Bloqueo atómico FOR UPDATE SKIP LOCKED en CLIN-PRIV-01 para SOL-2026-9376E648",
				Timestamp:      time.Now().Add(-2 * time.Hour),
			},
			{
				ID:             3,
				Entidad:        "UnidadSangre",
				EntidadID:      unidadID,
				Accion:         "RESERVA_SOAP_LEGACY",
				EstadoAnterior: "Disponible",
				EstadoNuevo:    "Reservada",
				UsuarioID:      "SOAP_GATEWAY_ESSALUD",
				Detalle:        "Reserva vía ServicioBloodLinkSOAP en HOSP-ESSALUD-04",
				Timestamp:      time.Now().Add(-90 * time.Minute),
			},
			{
				ID:             4,
				Entidad:        "UnidadSangre",
				EntidadID:      unidadID,
				Accion:         "LIBERAR_RESERVA_POR_CANCELACION",
				EstadoAnterior: "Reservada",
				EstadoNuevo:    "Disponible",
				UsuarioID:      "12",
				Detalle:        "Liberada por cancelación de emergencia SOL-2026-9376E648: Cancelada por el médico solicitante por cambio de requerimiento.",
				Timestamp:      time.Now().Add(-1 * time.Hour),
			},
		},
	}, nil
}

func TestSrvReportes_Dashboard_PDF_CSV_JSON(t *testing.T) {
	srv := NewSrvReportes(&mockReporteRepo{})
	ctx := context.Background()

	dash, err := srv.ObtenerDashboard(ctx)
	if err != nil || dash.TotalBancosRed != 4 {
		t.Fatalf("ObtenerDashboard error: %v", err)
	}

	jsonRep, err := srv.ObtenerTrazabilidadJSON(ctx, "UND-2026-0305")
	if err != nil || len(jsonRep.Historial) != 4 {
		t.Fatalf("ObtenerTrazabilidadJSON error: %v", err)
	}

	pdfBytes, pdfName, err := srv.GenerarTrazabilidadPDF(ctx, "UND-2026-0305")
	if err != nil || !bytes.HasPrefix(pdfBytes, []byte("%PDF-")) || pdfName != "trazabilidad_UND-2026-0305.pdf" {
		t.Fatalf("GenerarTrazabilidadPDF inválido: err=%v, len=%d, name=%s", err, len(pdfBytes), pdfName)
	}
	pdfStr := string(pdfBytes)
	for _, forbidden := range []string{"FOR UPDATE SKIP LOCKED", "ServicioBloodLinkSOAP", "SOAP_GATEWAY", "RF-13", "HEMODERIVADA", "CLIN-PRIV-01"} {
		if strings.Contains(pdfStr, forbidden) {
			t.Fatalf("GenerarTrazabilidadPDF contiene texto técnico prohibido: %q", forbidden)
		}
	}

	csvBytes, csvName, err := srv.GenerarTrazabilidadCSV(ctx, "UND-2026-0305")
	if err != nil || csvName != "trazabilidad_UND-2026-0305.csv" {
		t.Fatalf("GenerarTrazabilidadCSV error: err=%v, name=%s", err, csvName)
	}
	if !bytes.HasPrefix(csvBytes, []byte{0xEF, 0xBB, 0xBF}) {
		t.Fatalf("GenerarTrazabilidadCSV debe iniciar con BOM UTF-8")
	}

	csvNoBom := strings.TrimPrefix(string(csvBytes), "\xEF\xBB\xBF")
	for _, forbidden := range []string{"FOR UPDATE SKIP LOCKED", "ServicioBloodLinkSOAP", "SOAP_GATEWAY", "SYSTEM_SEED", "NINGUNO", "HOSP-MINSA-01", "CLIN-PRIV-01"} {
		if strings.Contains(csvNoBom, forbidden) {
			t.Fatalf("GenerarTrazabilidadCSV contiene texto técnico prohibido: %q", forbidden)
		}
	}

	reader := csv.NewReader(strings.NewReader(csvNoBom))
	reader.Comma = ';'
	rows, err := reader.ReadAll()
	if err != nil {
		t.Fatalf("error parseando CSV separado por ';': %v", err)
	}
	if len(rows) != 5 || len(rows[0]) != 10 {
		t.Fatalf("estructura CSV inesperada: filas=%d, columnas=%d", len(rows), len(rows[0]))
	}
	if rows[0][0] != "Unidad" || rows[0][2] != "Banco custodio" || rows[0][9] != "Detalle" {
		t.Fatalf("encabezados CSV inesperados: %+v", rows[0])
	}
	if rows[1][5] != "Registro de nueva unidad" || rows[1][6] != "Inicio" || rows[1][8] != "Sistema" {
		t.Fatalf("fila 1 CSV inesperada: %+v", rows[1])
	}
	if rows[2][5] != "Reserva para emergencia" || rows[2][8] != "Personal autorizado" {
		t.Fatalf("fila 2 CSV inesperada: %+v", rows[2])
	}
	if rows[3][5] != "Reserva en red regional" || rows[3][8] != "Red regional EsSalud" {
		t.Fatalf("fila 3 CSV inesperada: %+v", rows[3])
	}
	if formatearResponsableReporte("SOAP_GATEWAY_MINSA") != "Red regional MINSA" ||
		formatearResponsableReporte("SOAP_GATEWAY_CLINICA") != "Red regional privada" ||
		formatearResponsableReporte("SOAP_GATEWAY_OTRO") != "Red regional" {
		t.Fatalf("mapeo de pasarela SOAP inesperado")
	}
}
