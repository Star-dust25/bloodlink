package application

import (
	"bytes"
	"context"
	"encoding/csv"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/bloodlink/backend/internal/modules/reportes/domain"
	"github.com/bloodlink/backend/internal/modules/reportes/ports"
	"github.com/go-pdf/fpdf"
)

type SrvReportes struct {
	repo ports.IReporteRepository
}

func NewSrvReportes(repo ports.IReporteRepository) *SrvReportes {
	return &SrvReportes{repo: repo}
}

func (s *SrvReportes) ObtenerDashboard(ctx context.Context) (*domain.DashboardMetricas, error) {
	return s.repo.ConstruirMetricasDashboard(ctx)
}

func (s *SrvReportes) ObtenerTrazabilidadJSON(ctx context.Context, unidadID string) (*domain.TrazabilidadUnidadReporte, error) {
	return s.repo.ObtenerTrazabilidadUnidad(ctx, unidadID)
}

func (s *SrvReportes) GenerarTrazabilidadPDF(ctx context.Context, unidadID string) ([]byte, string, error) {
	rep, err := s.repo.ObtenerTrazabilidadUnidad(ctx, unidadID)
	if err != nil {
		return nil, "", err
	}

	const (
		marginX    = 15.0
		marginTop  = 14.0
		usableW    = 267.0 // A4 Landscape (297 mm) - 2*15 mm
		pageLimitY = 188.0
		lineH      = 4.4
		padV       = 4.4
	)

	pdf := fpdf.New("L", "mm", "A4", "")
	pdf.SetMargins(marginX, marginTop, marginX)
	pdf.SetAutoPageBreak(false, 14)
	pdf.AddPage()
	tr := pdf.UnicodeTranslatorFromDescriptor("")

	bancoHumano := nombreHospitalCompleto(rep.BancoID, rep.BancoNombre)
	fechaExt := formatearFechaSoloDiaReporte(rep.FechaExtraccion)
	fechaCad := formatearFechaSoloDiaReporte(rep.FechaCaducidad)
	estadoHumano := formatearEstadoReporte(rep.EstadoActual)
	origenHumano := formatearOrigenReporte(rep.Origen)
	emitidoTexto := formatearFechaHoraPeru(time.Now())

	// Franja superior de acento institucional BloodLink Turquesa (#2A8191)
	pdf.SetFillColor(42, 129, 145)
	pdf.Rect(0, 0, 297, 3.2, "F")

	// Cabecera institucional sobria
	pdf.SetY(11)
	pdf.SetX(marginX)
	pdf.SetFont("Helvetica", "B", 16)
	pdf.SetTextColor(34, 30, 30)
	pdf.CellFormat(167, 8, tr("BloodLink · Red de Bancos de Sangre"), "0", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 13)
	pdf.SetTextColor(42, 129, 145)
	pdf.CellFormat(100, 8, tr(fmt.Sprintf("%s · %s%s", rep.UnidadID, rep.TipoSangre, rep.FactorRh)), "0", 1, "R", false, 0, "")

	pdf.SetX(marginX)
	pdf.SetFont("Helvetica", "", 10.5)
	pdf.SetTextColor(83, 77, 74)
	pdf.CellFormat(167, 5.5, tr("Certificado de historial clínico de unidad"), "0", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 9)
	pdf.SetTextColor(102, 95, 89)
	pdf.CellFormat(100, 5.5, tr(fmt.Sprintf("Emitido el %s", emitidoTexto)), "0", 1, "R", false, 0, "")

	pdf.Ln(5)

	// Sección 1: Datos de la unidad (grilla limpia 2x4)
	pdf.SetX(marginX)
	pdf.SetFillColor(244, 249, 250)
	pdf.SetDrawColor(220, 232, 235)
	pdf.SetTextColor(42, 129, 145)
	pdf.SetFont("Helvetica", "B", 10)
	pdf.CellFormat(usableW, 8, tr("  1. Datos de la unidad"), "1", 1, "L", true, 0, "")

	dataRows := [][2][2]string{
		{
			{"Código de unidad", rep.UnidadID},
			{"Etiqueta / Código de barras", rep.CodigoBarras},
		},
		{
			{"Banco custodio", bancoHumano},
			{"Grupo sanguíneo y volumen", fmt.Sprintf("%s%s (%d mL)", rep.TipoSangre, rep.FactorRh, rep.VolumenMl)},
		},
		{
			{"Fecha de extracción", fechaExt},
			{"Válida hasta (42 días)", fechaCad},
		},
		{
			{"Estado actual", estadoHumano},
			{"Tipo de donación", origenHumano},
		},
	}

	const halfW = usableW / 2.0
	const labelW = 48.0
	const valW = halfW - labelW
	pdf.SetDrawColor(229, 222, 201)
	for _, pair := range dataRows {
		y := pdf.GetY()
		for i, item := range pair {
			x := marginX + float64(i)*halfW
			pdf.SetFillColor(250, 248, 242)
			pdf.Rect(x, y, labelW, 7.5, "DF")
			pdf.SetFillColor(255, 255, 255)
			pdf.Rect(x+labelW, y, valW, 7.5, "DF")

			pdf.SetXY(x+2.5, y+1.3)
			pdf.SetFont("Helvetica", "B", 8.5)
			pdf.SetTextColor(102, 95, 89)
			pdf.CellFormat(labelW-4, 5, tr(item[0]+":"), "0", 0, "L", false, 0, "")

			pdf.SetXY(x+labelW+2.5, y+1.3)
			pdf.SetFont("Helvetica", "", 9)
			pdf.SetTextColor(34, 30, 30)
			pdf.CellFormat(valW-4, 5, tr(item[1]), "0", 0, "L", false, 0, "")
		}
		pdf.SetXY(marginX, y+7.5)
	}

	pdf.Ln(6)

	// Sección 2: Recorrido de la bolsa (altura dinámica con SplitLines + MultiCell)
	colWidths := [5]float64{42, 50, 45, 32, 98} // Suma exacta = 267 mm
	headers := [5]string{"Fecha y hora", "Movimiento", "Cambio de estado", "Responsable", "Detalle"}

	drawSection2Header := func() {
		pdf.SetX(marginX)
		pdf.SetFillColor(244, 249, 250)
		pdf.SetDrawColor(220, 232, 235)
		pdf.SetTextColor(42, 129, 145)
		pdf.SetFont("Helvetica", "B", 10)
		pdf.CellFormat(usableW, 8, tr("  2. Recorrido de la bolsa"), "1", 1, "L", true, 0, "")

		pdf.SetX(marginX)
		pdf.SetFillColor(243, 239, 228)
		pdf.SetDrawColor(229, 222, 201)
		pdf.SetTextColor(34, 30, 30)
		pdf.SetFont("Helvetica", "B", 8.5)
		for idx, hTitle := range headers {
			pdf.CellFormat(colWidths[idx], 7.5, tr(" "+hTitle), "1", 0, "L", true, 0, "")
		}
		pdf.Ln(-1)
	}

	drawSection2Header()

	pdf.SetFont("Helvetica", "", 8.5)
	for rowIdx, ev := range rep.Historial {
		cells := [5]string{
			formatearFechaHoraPeru(ev.Timestamp),
			formatearAccionReporte(ev.Accion),
			formatearTransicionReporte(ev.EstadoAnterior, ev.EstadoNuevo),
			formatearResponsableReporte(ev.UsuarioID),
			sanearDetalleAuditoria(ev.Detalle),
		}

		pdf.SetFont("Helvetica", "", 8.5)
		maxLines := 1
		for colIdx, cellVal := range cells {
			wrapped := pdf.SplitLines([]byte(tr(cellVal)), colWidths[colIdx]-4)
			if len(wrapped) > maxLines {
				maxLines = len(wrapped)
			}
		}

		rowH := float64(maxLines)*lineH + padV
		if rowH < 8.5 {
			rowH = 8.5
		}

		if pdf.GetY()+rowH > pageLimitY {
			pdf.AddPage()
			pdf.SetFillColor(42, 129, 145)
			pdf.Rect(0, 0, 297, 3.2, "F")
			pdf.SetY(14)
			drawSection2Header()
			pdf.SetFont("Helvetica", "", 8.5)
		}

		y := pdf.GetY()
		isAlt := rowIdx%2 == 1
		pdf.SetDrawColor(229, 222, 201)

		x := marginX
		for colIdx, cellVal := range cells {
			if isAlt {
				pdf.SetFillColor(250, 248, 242)
			} else {
				pdf.SetFillColor(255, 255, 255)
			}
			pdf.Rect(x, y, colWidths[colIdx], rowH, "DF")

			pdf.SetXY(x+2, y+padV/2.0)
			pdf.SetFont("Helvetica", "", 8.5)
			pdf.SetTextColor(34, 30, 30)
			pdf.MultiCell(colWidths[colIdx]-4, lineH, tr(cellVal), "0", "L", false)
			x += colWidths[colIdx]
		}
		pdf.SetXY(marginX, y+rowH)
	}

	pdf.Ln(5)
	if pdf.GetY() > pageLimitY+4 {
		pdf.AddPage()
		pdf.SetY(14)
	}
	pdf.SetX(marginX)
	pdf.SetFont("Helvetica", "I", 8.5)
	pdf.SetTextColor(102, 95, 89)
	pdf.CellFormat(usableW, 5, tr(fmt.Sprintf("Emitido por BloodLink · %s", emitidoTexto)), "0", 1, "R", false, 0, "")

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, "", err
	}

	filename := fmt.Sprintf("trazabilidad_%s.pdf", rep.UnidadID)
	return buf.Bytes(), filename, nil
}

func (s *SrvReportes) GenerarTrazabilidadCSV(ctx context.Context, unidadID string) ([]byte, string, error) {
	rep, err := s.repo.ObtenerTrazabilidadUnidad(ctx, unidadID)
	if err != nil {
		return nil, "", err
	}

	var buf bytes.Buffer
	// UTF-8 BOM para compatibilidad con Microsoft Excel en español
	buf.Write([]byte{0xEF, 0xBB, 0xBF})

	writer := csv.NewWriter(&buf)
	writer.Comma = ';'
	writer.UseCRLF = true

	_ = writer.Write([]string{
		"Unidad",
		"Código de barras",
		"Banco custodio",
		"Grupo sanguíneo",
		"Fecha y hora",
		"Movimiento",
		"Estado anterior",
		"Estado nuevo",
		"Responsable",
		"Detalle",
	})

	grupo := rep.TipoSangre + rep.FactorRh
	banco := nombreHospitalCompleto(rep.BancoID, rep.BancoNombre)
	for _, ev := range rep.Historial {
		_ = writer.Write([]string{
			rep.UnidadID,
			rep.CodigoBarras,
			banco,
			grupo,
			formatearFechaHoraPeru(ev.Timestamp),
			formatearAccionReporte(ev.Accion),
			formatearEstadoAnteriorCSV(ev.EstadoAnterior),
			formatearEstadoReporte(ev.EstadoNuevo),
			formatearResponsableReporte(ev.UsuarioID),
			sanearDetalleAuditoria(ev.Detalle),
		})
	}
	writer.Flush()

	filename := fmt.Sprintf("trazabilidad_%s.csv", rep.UnidadID)
	return buf.Bytes(), filename, writer.Error()
}

func zonaHorariaPeru() *time.Location {
	if loc, err := time.LoadLocation("America/Lima"); err == nil {
		return loc
	}
	return time.FixedZone("PET", -5*3600)
}

func nombreHospitalCompleto(bancoID, fallback string) string {
	switch strings.TrimSpace(bancoID) {
	case "HOSP-MINSA-01":
		return "Hospital Santa Rosa"
	case "HOSP-ESSALUD-04":
		return "Hospital Cayetano Heredia"
	case "HOSP-MINSA-02":
		return "Hospital de Apoyo Sullana"
	case "CLIN-PRIV-01":
		return "Clínica Miraflores (Auna Piura)"
	default:
		if strings.TrimSpace(fallback) != "" {
			return fallback
		}
		return bancoID
	}
}

func sanearDetalleAuditoria(raw string) string {
	text := strings.TrimSpace(raw)
	if text == "" {
		return "Movimiento registrado."
	}

	replacements := [][2]string{
		{"Bloqueo atómico FOR UPDATE SKIP LOCKED en ", "Reserva automática de stock en "},
		{"Bloqueo atomico FOR UPDATE SKIP LOCKED en ", "Reserva automática de stock en "},
		{"Reserva vía ServicioBloodLinkSOAP en ", "Reserva coordinada desde la red regional en "},
		{"Reserva via ServicioBloodLinkSOAP en ", "Reserva coordinada desde la red regional en "},
		{"ServicioBloodLinkSOAP", "red regional"},
		{"HOSP-MINSA-01", "Hospital Santa Rosa"},
		{"HOSP-ESSALUD-04", "Hospital Cayetano Heredia"},
		{"HOSP-MINSA-02", "Hospital de Apoyo Sullana"},
		{"CLIN-PRIV-01", "Clínica Miraflores"},
		{"en banco Hospital", "en Hospital"},
		{"en banco Clínica", "en Clínica"},
		{"->", "a"},
	}
	for _, r := range replacements {
		text = strings.ReplaceAll(text, r[0], r[1])
	}
	return strings.Join(strings.Fields(text), " ")
}

func formatearEstadoReporte(estado string) string {
	if strings.TrimSpace(estado) == "Caducada" {
		return "Vencida"
	}
	if strings.TrimSpace(estado) == "" {
		return "Disponible"
	}
	return strings.TrimSpace(estado)
}

func formatearEstadoAnteriorCSV(anterior string) string {
	ant := strings.TrimSpace(anterior)
	if ant == "" || strings.EqualFold(ant, "NINGUNO") {
		return "Inicio"
	}
	return formatearEstadoReporte(ant)
}

func formatearTransicionReporte(anterior, nuevo string) string {
	ant := strings.TrimSpace(anterior)
	nuevoFmt := formatearEstadoReporte(nuevo)
	if ant == "" || strings.EqualFold(ant, "NINGUNO") || strings.EqualFold(ant, strings.TrimSpace(nuevo)) {
		return fmt.Sprintf("Registrada como %s", nuevoFmt)
	}
	return fmt.Sprintf("%s a %s", formatearEstadoReporte(ant), nuevoFmt)
}

func formatearResponsableReporte(usuarioID string) string {
	u := strings.TrimSpace(usuarioID)
	if u == "" || strings.EqualFold(u, "SYSTEM_SEED") || strings.EqualFold(u, "SYSTEM") || strings.EqualFold(u, "SYSTEM_EXPIRATION") {
		return "Sistema"
	}
	upper := strings.ToUpper(u)
	switch upper {
	case "SOAP_GATEWAY_ESSALUD":
		return "Red regional EsSalud"
	case "SOAP_GATEWAY_MINSA":
		return "Red regional MINSA"
	case "SOAP_GATEWAY_PRIVADA", "SOAP_GATEWAY_CLINICA":
		return "Red regional privada"
	}
	if strings.HasPrefix(upper, "SOAP_GATEWAY") || strings.Contains(upper, "SOAP") {
		return "Red regional"
	}
	if _, err := strconv.Atoi(u); err == nil {
		return "Personal autorizado"
	}
	return u
}

func formatearOrigenReporte(origen string) string {
	switch strings.TrimSpace(origen) {
	case "DONACION_VOLUNTARIA":
		return "Donación voluntaria"
	case "CAMPANA_REGIONAL", "CAMPANA_REGIONAL_MINSA":
		return "Campaña regional"
	case "REPOSICION_FAMILIAR":
		return "Reposición familiar"
	default:
		return origen
	}
}

func formatearAccionReporte(accion string) string {
	switch strings.TrimSpace(accion) {
	case "REGISTRO_INICIAL":
		return "Ingreso inicial al banco"
	case "REGISTRAR_INGRESO_UNIDAD":
		return "Registro de nueva unidad"
	case "ACTUALIZAR_ESTADO_UNIDAD":
		return "Actualización de estado"
	case "RESERVA_AUTOMATICA_MATCHING":
		return "Reserva para emergencia"
	case "RESERVA_SOAP_LEGACY":
		return "Reserva en red regional"
	case "CONFIRMAR_TRANSFUSION":
		return "Transfusión confirmada"
	case "LIBERAR_RESERVA_POR_CANCELACION":
		return "Unidad liberada por cancelación"
	case "VENCIMIENTO_AUTOMATICO_UNIDAD":
		return "Unidad marcada como vencida"
	default:
		return accion
	}
}

var mesesCortosEs = [12]string{
	"ene", "feb", "mar", "abr", "may", "jun",
	"jul", "ago", "sep", "oct", "nov", "dic",
}

func formatearFechaSoloDiaReporte(iso string) string {
	clean := strings.TrimSpace(iso)
	isoMatch := regexp.MustCompile(`^(\d{4})-(\d{2})-(\d{2})`).FindStringSubmatch(clean)
	if len(isoMatch) == 4 {
		y, _ := strconv.Atoi(isoMatch[1])
		m, _ := strconv.Atoi(isoMatch[2])
		d, _ := strconv.Atoi(isoMatch[3])
		if m >= 1 && m <= 12 {
			return fmt.Sprintf("%d %s %d", d, mesesCortosEs[m-1], y)
		}
	}
	return clean
}

func formatearFechaHoraPeru(ts time.Time) string {
	if ts.IsZero() {
		return "-"
	}
	locTs := ts.In(zonaHorariaPeru())
	hour24 := locTs.Hour()
	ampm := "a. m."
	if hour24 >= 12 {
		ampm = "p. m."
	}
	hour12 := hour24 % 12
	if hour12 == 0 {
		hour12 = 12
	}
	return fmt.Sprintf(
		"%d %s %d · %d:%02d %s",
		locTs.Day(),
		mesesCortosEs[int(locTs.Month())-1],
		locTs.Year(),
		hour12,
		locTs.Minute(),
		ampm,
	)
}
