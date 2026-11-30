package application

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/bloodlink/backend/internal/events"
	"github.com/bloodlink/backend/internal/modules/notificaciones/domain"
)

type mockNotifRepo struct {
	mu         sync.Mutex
	items      []domain.Notificacion
	unidades   []domain.UnidadPorCaducar
	estados    map[string]string
	auditorias []string
}

func newMockNotifRepo(unidades ...domain.UnidadPorCaducar) *mockNotifRepo {
	estados := make(map[string]string, len(unidades))
	for _, u := range unidades {
		estados[u.UnidadID] = "Disponible"
	}
	return &mockNotifRepo{
		unidades: unidades,
		estados:  estados,
	}
}

func (m *mockNotifRepo) GuardarNotificacion(_ context.Context, n *domain.Notificacion) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.items = append(m.items, *n)
	return nil
}

func (m *mockNotifRepo) ListarNotificaciones(_ context.Context, _ string, _ int) ([]domain.Notificacion, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	res := make([]domain.Notificacion, len(m.items))
	copy(res, m.items)
	return res, nil
}

func (m *mockNotifRepo) BuscarDonantesCompatibles(_ context.Context, _, _ string) ([]domain.DonanteConvocable, error) {
	return []domain.DonanteConvocable{
		{DonanteID: "DON-2026-4401", NombreCompleto: "MARIA QUISPE", Correo: "m@q.pe", TipoSangre: "O", FactorRh: "+", BancoPreferidoID: "HOSP-MINSA-01"},
	}, nil
}

func (m *mockNotifRepo) BuscarUnidadesProximasACaducar7Dias(_ context.Context) ([]domain.UnidadPorCaducar, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.unidades) == 0 {
		return []domain.UnidadPorCaducar{
			{UnidadID: "UND-2026-0106", CodigoBarras: "BL-MINSA01-0106", BancoID: "HOSP-MINSA-01", TipoSangre: "O", FactorRh: "-", FechaCaducidad: "2026-06-19", DiasRestantes: 4, AlertaCaducidad: "AMARILLO"},
		}, nil
	}
	res := make([]domain.UnidadPorCaducar, 0, len(m.unidades))
	for _, u := range m.unidades {
		estado := m.estados[u.UnidadID]
		if estado == "" || estado == "Disponible" {
			res = append(res, u)
		}
	}
	return res, nil
}

func (m *mockNotifRepo) MarcarUnidadComoCaducadaConAuditoria(_ context.Context, unidadID, detalle string) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.estados == nil {
		m.estados = map[string]string{}
	}
	if m.estados[unidadID] != "" && m.estados[unidadID] != "Disponible" {
		return false, nil
	}
	m.estados[unidadID] = "Caducada"
	m.auditorias = append(m.auditorias, unidadID+":"+detalle)
	return true, nil
}

func (m *mockNotifRepo) ExisteAlertaCaducidad(_ context.Context, unidadID, severidad string, desde *time.Time) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, item := range m.items {
		if item.Evento != string(events.EventUnidadProximaACaducar) {
			continue
		}
		if !strings.Contains(item.Mensaje, "Unidad "+unidadID+" ") {
			continue
		}
		if severidad != "" && !strings.Contains(item.Mensaje, "["+severidad+"]") {
			continue
		}
		if desde != nil && item.Timestamp.Before(*desde) {
			continue
		}
		return true, nil
	}
	return false, nil
}

func TestSrvNotificaciones_EventosYJobCaducidad(t *testing.T) {
	repo := &mockNotifRepo{}
	bus := events.NewInMemoryEventBus(64, 2)
	srv := NewSrvNotificaciones(repo, bus)
	srv.RegistrarSuscripcionesEventos()

	ctx := context.Background()

	// 1. Ejecutar job de caducidad a 7 días (RF-08)
	jobResp, err := srv.EjecutarJobVerificacionCaducidad(ctx)
	if err != nil || jobResp.TotalDetectadas != 1 {
		t.Fatalf("EjecutarJobVerificacionCaducidad error: %v", err)
	}

	// 2. Publicar todos los eventos de dominio soportados
	bus.Publish(ctx, events.EventUnidadRegistrada, map[string]any{"codigoBarras": "BL-1", "tipoSangre": "O", "factorRh": "+", "bancoId": "HOSP-MINSA-01"})
	bus.Publish(ctx, events.EventEstadoUnidadActualizado, map[string]any{"unidadId": "UND-1", "estadoAnterior": "Disponible", "estadoNuevo": "Reservada"})
	bus.Publish(ctx, events.EventEmergenciaReservada, map[string]any{"solicitudId": "SOL-1", "origenAsignacion": "LOCAL", "cantidad": 2, "tipoSangre": "O", "factorRh": "+", "bancoAsignadoId": "HOSP-MINSA-01", "hospitalOrigenId": "HOSP-MINSA-01"})
	bus.Publish(ctx, events.EventSolicitudCancelada, map[string]any{"solicitudId": "SOL-1", "unidadesLiberadas": 2, "bancoAsignadoId": "HOSP-MINSA-01", "motivo": "Cancelada"})
	bus.Publish(ctx, events.EventStockCriticoDetectado, map[string]any{
		"solicitudId": "SOL-2026-0899",
		"tipoSangre":  "O",
		"factorRh":    "+",
	})

	time.Sleep(50 * time.Millisecond)
	bus.Close()

	list, err := srv.ListarNotificaciones(ctx, "", 0)
	if err != nil || len(list) < 7 {
		t.Fatalf("esperaba al menos 7 notificaciones generadas por eventos, obtuvo %d (err=%v)", len(list), err)
	}
}

func TestSrvNotificaciones_VerificacionCaducidad_AutoVencimientoEIdempotencia(t *testing.T) {
	repo := newMockNotifRepo(
		domain.UnidadPorCaducar{
			UnidadID:        "UND-EXP-001",
			CodigoBarras:    "BL-MINSA01-EXP1",
			BancoID:         "HOSP-MINSA-01",
			TipoSangre:      "O",
			FactorRh:        "-",
			FechaCaducidad:  "2026-11-26",
			DiasRestantes:   -3,
			AlertaCaducidad: "ROJO",
		},
		domain.UnidadPorCaducar{
			UnidadID:        "UND-SOON-002",
			CodigoBarras:    "BL-MINSA01-SOON2",
			BancoID:         "HOSP-MINSA-01",
			TipoSangre:      "A",
			FactorRh:        "+",
			FechaCaducidad:  "2026-12-03",
			DiasRestantes:   4,
			AlertaCaducidad: "AMARILLO",
		},
	)

	bus := events.NewInMemoryEventBus(64, 2)
	defer bus.Close()

	srv := NewSrvNotificaciones(repo, bus)
	srv.RegistrarSuscripcionesEventos()

	ctx := context.Background()

	// Primera ejecución: marca UND-EXP-001 como Caducada y emite 2 alertas (1 vencida + 1 preventiva)
	resp1, err := srv.EjecutarJobVerificacionCaducidad(ctx)
	if err != nil {
		t.Fatalf("primera ejecución falló: %v", err)
	}
	if resp1.TotalDetectadas != 2 || resp1.UnidadesMarcadasVencidas != 1 || resp1.AlertasPublicadas != 2 {
		t.Fatalf("esperaba TotalDetectadas=2, UnidadesMarcadasVencidas=1, AlertasPublicadas=2; obtuvo %+v", resp1)
	}

	time.Sleep(50 * time.Millisecond)

	repo.mu.Lock()
	estadoExp := repo.estados["UND-EXP-001"]
	estadoSoon := repo.estados["UND-SOON-002"]
	audCount := len(repo.auditorias)
	notifCount1 := len(repo.items)
	repo.mu.Unlock()

	if estadoExp != "Caducada" {
		t.Fatalf("esperaba UND-EXP-001 en estado Caducada, obtuvo %q", estadoExp)
	}
	if estadoSoon != "Disponible" {
		t.Fatalf("esperaba UND-SOON-002 en estado Disponible, obtuvo %q", estadoSoon)
	}
	if audCount != 1 {
		t.Fatalf("esperaba 1 registro de auditoría, obtuvo %d", audCount)
	}
	if notifCount1 != 2 {
		t.Fatalf("esperaba 2 notificaciones guardadas tras corrida 1, obtuvo %d", notifCount1)
	}

	// Segunda ejecución consecutiva en el mismo día: 0 marcadas vencidas, 0 alertas duplicadas
	resp2, err := srv.EjecutarJobVerificacionCaducidad(ctx)
	if err != nil {
		t.Fatalf("segunda ejecución falló: %v", err)
	}
	if resp2.TotalDetectadas != 1 || resp2.UnidadesMarcadasVencidas != 0 || resp2.AlertasPublicadas != 0 {
		t.Fatalf("esperaba TotalDetectadas=1, UnidadesMarcadasVencidas=0, AlertasPublicadas=0 en corrida idempotente; obtuvo %+v", resp2)
	}

	time.Sleep(50 * time.Millisecond)

	repo.mu.Lock()
	notifCount2 := len(repo.items)
	audCount2 := len(repo.auditorias)
	repo.mu.Unlock()

	if notifCount2 != 2 {
		t.Fatalf("no debía generar alertas duplicadas en segunda corrida, obtuvo %d", notifCount2)
	}
	if audCount2 != 1 {
		t.Fatalf("no debía generar auditorías duplicadas en segunda corrida, obtuvo %d", audCount2)
	}
}
