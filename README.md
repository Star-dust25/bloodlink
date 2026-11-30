# BloodLink — Red Regional de Bancos de Sangre (Piura)

**BloodLink** es una plataforma clínica e institucional de coordinación hemoterápica diseñada para la red de bancos de sangre de **Piura, Perú** (MINSA, EsSalud y sector privado). Permite despachar solicitudes de emergencia con búsqueda automática en red, controlar el inventario de bolsas con vigencia de 42 días, auditar la cadena de custodia de cada unidad (con exportación oficial en PDF y Excel CSV), gestionar alertas preventivas de caducidad y habilitar el registro público de donantes voluntarios validados con RENIEC.

---

## 1. Descripción general y despliegue en producción

### ¿Qué resuelve BloodLink?
- **Coordinación de emergencias hemoterápicas:** evalúa stock en el hospital solicitante (`LOCAL`) y, si no hay unidades suficientes, busca automáticamente en los bancos cercanos de la red (`RED_EXTERNA`) mediante cálculo geográfico Haversine e interoperabilidad SOAP para hospitales legados, reservando las bolsas de forma atómica o activando búsqueda de donantes (`En Espera de Donantes`) cuando no existe stock.
- **Gestión de inventario en red:** registra nuevas bolsas con cálculo automático de caducidad (`+42` días), validando que no ingresen unidades ya vencidas y controlando transiciones seguras (`Disponible`, `Reservada`, `Transfundida`, `Caducada`).
- **Trazabilidad y reportes oficiales:** reconstruye la historia clínica completa de cada unidad desde su ingreso hasta su transfusión, liberación o vencimiento, descargable en certificado **PDF horizontal** y **CSV UTF-8 con BOM (`;`)** compatible con Microsoft Excel.
- **Alertas preventivas idempotentes:** detecta bolsas próximas a vencer (`<= 7` días) y convierte automáticamente las unidades `Disponible` ya caducadas a `Caducada` con su asiento de auditoría, sin generar avisos duplicados.
- **Portal de donantes voluntarios:** flujo público de 2 pasos con validación de identidad ante el servicio RENIEC integrado, cifrado de datos personales sensibles (DNI y celular) en PostgreSQL y gestión de bajas lógicas.

### Servicios desplegados

| Servicio | Plataforma | URL / Endpoint | Notas |
| :--- | :--- | :--- | :--- |
| **Frontend Web (Angular)** | Vercel | `https://bloodlink-one-rouge.vercel.app` *(placeholder configurable según proyecto en Vercel)* | Proxy `/api/*`, `/soap/*` y `/health` configurado en `frontend/vercel.json` |
| **Backend API + SOAP (Go)** | Render | `https://bloodlink-backend-f70s.onrender.com` | Monolito modular en Docker conectado a PostgreSQL administrado |
| **Healthcheck del Backend** | Render | `https://bloodlink-backend-f70s.onrender.com/health` | También disponible en `/api/v1/health` (`GET` / `HEAD`) |

---

## 2. Stack tecnológico (versiones reales)

| Capa | Tecnología | Versión exacta | Uso principal en el proyecto |
| :--- | :--- | :--- | :--- |
| **Backend** | Go | `1.26.10` | Lenguaje principal y runtime compilado estático (`CGO_ENABLED=0`) |
| **Framework HTTP** | `github.com/gin-gonic/gin` | `v1.12.0` | Enrutamiento REST `/api/v1`, bus SOAP `/soap/v1` y middlewares |
| **ORM y BD** | `gorm.io/gorm` + `gorm.io/driver/postgres` + `jackc/pgx/v5` | `v1.31.2` / `v1.6.3` / `v5.13.0` | Persistencia transaccional en **PostgreSQL 15+** y `AutoMigrate` |
| **Reportes PDF / CSV** | `github.com/go-pdf/fpdf` + `encoding/csv` | `v0.9.0` + stdlib | Certificado PDF horizontal A4 (`UTF-8` / CP1252) y CSV UTF-8 BOM (`;`) |
| **Seguridad y Cripto** | `golang-jwt/jwt/v5` + `golang.org/x/crypto` + `crypto/aes` | `v5.3.1` / `v0.59.0` + stdlib | Autenticación JWT HS256, hashing `bcrypt` y cifrado PII **AES-256-GCM** |
| **Configuración** | `github.com/joho/godotenv` | `v1.5.1` | Carga de `.env` en desarrollo y variables de entorno en producción |
| **Frontend** | Angular (Standalone, Signals, `OnPush`) | `^22.2.0` | Interfaz reactiva sin NgModules ni Zone-heavy boilerplate |
| **Lenguaje Frontend** | TypeScript + RxJS | `~6.0.2` / `~7.8.0` | Tipado estricto y manejo de flujos HTTP |
| **Mapas** | Leaflet + `@types/leaflet` (OpenStreetMap) | `^1.9.4` / `^1.9.22` | Visualización georreferenciada de bancos de sangre en Piura |
| **Estilos UI** | CSS puro (`src/styles.css`) | Nativo | Sistema editorial propio sin Bootstrap, Tailwind ni librerías externas |
| **Pruebas** | Vitest + `jsdom` (Frontend) / `testing` + `httptest` (Backend) | `^5.0.0` / `^30.0.0` / Go stdlib | Pruebas unitarias de servicios, dominio, componentes y HTTP |
| **Infraestructura** | Docker (`golang:1.26-alpine` / `alpine:3.20`), Compose, Render, Vercel | Multi-stage | Contenedores reproducibles con `ca-certificates` y `tzdata` |

---

## 3. Arquitectura y estructura del repositorio

El backend implementa un **monolito modular bajo Arquitectura Hexagonal (Ports & Adapters)** en Go. Cada módulo de negocio encapsula su núcleo en `domain` y `application`, define contratos en `ports` y expone o consume integraciones en `adapters/inbound` y `adapters/outbound`. Un **Bus de Eventos en memoria (`InMemoryEventBus`)** desacopla la emisión de alertas de inventario, emergencias y caducidad hacia `notificaciones`, mientras que el adaptador **SOAP 1.1 / WSDL 1.1 / UDDI** corre embebido en el mismo binario para atender la validación RENIEC y reservas legadas de EsSalud sin dependencias externas adicionales en producción.

```text
bloodlink-platform/
├── docker-compose.yml                    # Orquestación local (postgres, backend, frontend)
├── render.yaml                           # Blueprint de despliegue en Render (DB + Web Service)
├── README.md
├── backend/
│   ├── Dockerfile                        # Multi-stage golang:1.26-alpine -> alpine:3.20
│   ├── go.mod
│   ├── cmd/
│   │   ├── api/main.go                   # Arranque HTTP, DI, Bus de Eventos, SOAP y Healthcheck
│   │   └── loadtest/main.go              # Utilidad de pruebas de carga
│   └── internal/
│       ├── config/config.go              # Variables de entorno, DATABASE_URL, CORS y SSL
│       ├── database/postgres.go          # InitPostgres, AutoMigrate y SeedDatabase idempotente
│       ├── events/                       # IEventBus y eventos de dominio asíncronos
│       ├── middleware/middleware.go      # CORS (con Content-Disposition), JWT y RBAC
│       ├── models/orm_models.go          # Modelos GORM y nombres reales de tablas PostgreSQL
│       └── modules/
│           ├── auth/                     # Autenticación JWT y bloqueo tras intentos fallidos
│           ├── donantes/                 # Registro de donantes, cifrado AES-256-GCM y bajas
│           ├── emergencias/              # Matching geográfico, reservas, confirmación y cancelación
│           ├── integracion/              # Servidor/Cliente SOAP 1.1, WSDL, UDDI, RENIEC y Haversine
│           ├── inventario/               # Unidades de sangre, bancos, stock y máquina de estados
│           ├── notificaciones/           # Alertas en panel/SMS/correo y job idempotente de vencimientos
│           └── reportes/                 # Dashboard regional y trazabilidad JSON, PDF y CSV
└── frontend/
    ├── angular.json                      # Build de producción, budgets (4 kB por componente) y fileReplacements
    ├── package.json                      # Angular 22.2, Leaflet 1.9.4, Vitest 5
    ├── vercel.json                       # Rewrites hacia Render (/api, /soap, /health) y fallback SPA
    └── src/
        ├── styles.css                    # Sistema de diseño global y breakpoints móviles/tablets
        ├── environments/                 # environment.ts y environment.prod.ts
        └── app/
            ├── app.routes.ts             # Rutas públicas y workspace protegido con guards
            ├── core/                     # config, guards (auth/role), interceptors, models, services, utils
            ├── layout/
            │   ├── public-layout/        # Shell de rutas públicas informativas
            │   └── workspace-layout/     # Sidebar sticky desktop, cajón móvil y modal de cierre de sesión
            ├── shared/ui/                # Componentes UI reutilizables (sin librerías externas)
            └── features/
                ├── home/                 # Portada pública e información de red
                ├── interoperabilidad/    # Consola descriptiva del estándar SOAP / UDDI
                ├── auth/                 # Pantalla de inicio de sesión con cuentas demo
                ├── dashboard/            # Resumen general y alertas de atención inmediata
                ├── emergencias/          # Listado, nueva solicitud con mapa y detalle/acciones
                ├── inventario/           # Stock por banco, bolsas registradas e ingreso de unidad
                ├── trazabilidad/         # Historial de custodia y descarga PDF / Excel CSV
                ├── donantes/             # Listado institucional y registro público en 2 pasos
                └── notificaciones/       # Centro de avisos y revisión manual de vencimientos
```

---

## 4. Modelo de datos y entidades de PostgreSQL

Las tablas se crean y sincronizan automáticamente mediante `GORM AutoMigrate` a partir de `backend/internal/models/orm_models.go`:

| Tabla real (`TableName`) | Clave primaria | Relaciones / Índices clave | Estados / Valores válidos | Descripción y seguridad |
| :--- | :--- | :--- | :--- | :--- |
| `bancos_sangre` | `id` (`varchar(32)`) | Índice en `jurisdiccion` | `tipo_institucion`: `MINSA`, `EsSalud`, `Privada`; `es_legacy_soap` (`bool`) | Catálogo de hospitales y clínicas de la red regional Piura con coordenadas GPS |
| `usuarios_personal` | `id` (`uint`, autoincrement) | Únicos: `documento_identidad`, `email`; índice en `rol`, `hospital_id` | `rol`: `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Personal autorizado; contraseñas con `bcrypt` y bloqueo temporal (`intentos_fallidos`, `bloqueado_hasta`) |
| `unidades_sangre` | `id` (`varchar(36)`) | Único: `codigo_barras`; índice compuesto `(banco_id, tipo_sangre, factor_rh, estado)`; índice en `fecha_caducidad` | `estado`: `Disponible`, `Reservada`, `Transfundida`, `Caducada` | Inventario unitario de bolsas (42 días de vigencia, volumen y origen de captación) |
| `solicitudes_emergencia` | `id` (`varchar(36)`) | Índices en `fecha_hora`, `hospital_origen_id`, `medico_id`, `estado_solicitud` | `urgencia`: `ALTA_VITAL`, `MEDIA`; `estado_solicitud`: `Registrada`, `Buscando Stock`, `Reservada`, `En Espera de Donantes`, `Atendida`, `Cancelada` | Solicitudes de emergencia, resultado de matching (`LOCAL`, `RED_EXTERNA`, `NINGUNO`), distancia y tiempo estimado |
| `solicitud_unidades` | `id` (`uint`, autoincrement) | FK/relación `OnDelete:CASCADE` hacia `solicitudes_emergencia` (`solicitud_id`, `unidad_id`) | - | Tabla pivote que vincula cada emergencia con las bolsas reservadas o transfundidas |
| `donantes` | `id` (`varchar(36)`) | Único: `dni_hash` (`sha256` hex); índices en `tipo_sangre`, `factor_rh`, `activo` | `activo` (`bool`), `habilitado_convocatorias` (`bool`), `validado_reniec` (`bool`) | Padrón de donantes voluntarios. **Seguridad PII:** `dni_cifrado` y `celular_cifrado` se cifran con **AES-256-GCM** y los duplicados se verifican con `dni_hash` |
| `audit_logs` | `id` (`uint`, autoincrement) | Índices en `entidad`, `entidad_id`, `timestamp` | Acciones: `REGISTRO_INICIAL`, `REGISTRO_INGRESO_UNIDAD`, `ACTUALIZAR_ESTADO_UNIDAD`, `RESERVA_AUTOMATICA_MATCHING`, `RESERVA_SOAP_LEGACY`, `CONFIRMAR_TRANSFUSION`, `LIBERAR_RESERVA_POR_CANCELACION`, `VENCIMIENTO_AUTOMATICO_UNIDAD` | Bitácora inmutable para trazabilidad clínica, auditoría automática de vencimientos y certificados PDF/CSV |
| `notificacion_logs` | `id` (`uint`, autoincrement) | Índices en `tipo_evento`, `created_at` | `canal`: `ALERTA_PANEL`, `SMS`, `EMAIL` | Registro de avisos operativos, alertas preventivas de caducidad y convocatorias a donantes |

---

## 5. Roles, matriz RBAC y cuentas demo

### Cuentas demo presembradas (Hospital Santa Rosa — `HOSP-MINSA-01`)

| Rol | Nombre completo | Correo electrónico | Contraseña |
| :--- | :--- | :--- | :--- |
| `MEDICO` | Dr. Carlos Mendoza | `medico@bloodlink.gob.pe` | `Medico123!` |
| `PERSONAL_BANCO` | Lic. María Torres | `banco@bloodlink.gob.pe` | `Banco123!` |
| `COORDINADOR` | Mg. Roberto Paredes | `coordinador@bloodlink.gob.pe` | `Coord123!` |

### Matriz de permisos por rol (RBAC)

| Funcionalidad / Recurso | Público (sin sesión) | `MEDICO` | `PERSONAL_BANCO` | `COORDINADOR` |
| :--- | :---: | :---: | :---: | :---: |
| Inicio (`/`, `/interoperabilidad`, `/login`) y registro de donante (`/donantes/registro`) | Permitido | Permitido | Permitido | Permitido |
| Resumen general (`/dashboard` y `GET /reportes/dashboard`) | Denegado | Permitido | Permitido | Permitido |
| Ver emergencias y detalle (`/emergencias`, `/emergencias/:solicitudId`) | Denegado | Permitido | Permitido | Permitido |
| Crear y cancelar solicitudes de emergencia (`/emergencias/nueva`, `POST /emergencias`, `PATCH .../cancelar`) | Denegado | Permitido | Denegado | Denegado |
| Confirmar transfusión de reserva (`PUT /emergencias/:solicitudId/confirmar`) | Denegado | Permitido | Permitido | Denegado |
| Consultar stock e inventario (`/inventario`, `GET /inventario/stock`, `GET /inventario/unidades`) | Denegado | Permitido | Permitido | Permitido |
| Registrar nueva unidad y cambiar estado manual (`/inventario/nueva`, `POST /inventario/unidades`, `PATCH .../estado`) | Denegado | Denegado | Permitido | Denegado |
| Historial de unidad y descarga PDF/CSV (`/trazabilidad`, `GET /reportes/trazabilidad/:unidadId`) | Denegado | Denegado | Permitido | Permitido |
| Directorio y gestión de donantes (`/donantes`, `GET/PUT/DELETE /donantes...`) | Denegado | Denegado | Permitido | Permitido |
| Ver alertas y avisos (`/notificaciones`, `GET /notificaciones`) | Denegado | Permitido | Permitido | Permitido |
| Ejecutar revisión de vencimientos (`POST /notificaciones/verificar-caducidad`) | Denegado | Denegado | Permitido | Permitido |

---

## 6. Referencia completa de endpoints API (REST y SOAP)

### Salud del servicio

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET`, `HEAD` | `/health` | Público | Verifica conectividad con PostgreSQL y estado del bus de eventos (`status: "ok"`) |
| `GET`, `HEAD` | `/api/v1/health` | Público | Alias bajo `/api/v1` para monitoreo y proxy de Vercel |

### Autenticación (`/api/v1/auth`)

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Público | Autentica credenciales, emite JWT HS256 y bloquea temporalmente tras intentos fallidos (`423`) |
| `GET` | `/api/v1/auth/me` | Autenticado (todos los roles) | Devuelve el perfil del usuario autenticado extraído del token JWT |

### Dashboard y Reportes (`/api/v1/reportes`)

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reportes/dashboard` | `COORDINADOR`, `MEDICO`, `PERSONAL_BANCO` | Métricas agregadas de stock por grupo, emergencias recientes y unidades próximas a vencer |
| `GET` | `/api/v1/reportes/trazabilidad/:unidadId` | `COORDINADOR`, `PERSONAL_BANCO` | Historial completo de custodia en JSON, PDF (`?format=pdf`) o CSV Excel UTF-8 BOM (`?format=csv`) |

### Emergencias (`/api/v1/emergencias`)

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/emergencias` | `MEDICO` | Crea solicitud y ejecuta matching (`LOCAL` o `RED_EXTERNA`). Si no hay stock en red retorna `409 Conflict` |
| `GET` | `/api/v1/emergencias` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Lista solicitudes de emergencia (soporta filtro opcional `?estado=...`) |
| `GET` | `/api/v1/emergencias/:solicitudId` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Obtiene detalle completo de la solicitud, banco asignado y bolsas reservadas |
| `PATCH` | `/api/v1/emergencias/:solicitudId/cancelar` | `MEDICO` | Cancela la solicitud con motivo y libera las bolsas reservadas a `Disponible` |
| `PUT` | `/api/v1/emergencias/:solicitudId/confirmar` | `MEDICO`, `PERSONAL_BANCO` | Confirma la transfusión (`Reservada` a `Atendida` y bolsas a `Transfundida`) |

### Inventario (`/api/v1/inventario`)

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/inventario/stock` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Stock consolidado por banco y grupo sanguíneo (`?tipoSangre`, `?factorRh`, `?estado`, `?hospitalId`) |
| `GET` | `/api/v1/inventario/unidades` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Lista bolsas individuales con filtro por grupo, Rh, estado o banco (`hospitalId` / `bancoId`) |
| `GET` | `/api/v1/inventario/unidades/:unidadId` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Detalle puntual de una unidad de sangre |
| `POST` | `/api/v1/inventario/unidades` | `PERSONAL_BANCO` | Registra nueva bolsa (+42 días de caducidad); rechaza con `422` si ya está vencida |
| `PATCH` | `/api/v1/inventario/unidades/:unidadId/estado` | `PERSONAL_BANCO` | Actualiza el estado de la unidad respetando la máquina de estados del dominio |

### Donantes (`/api/v1/donantes`)

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/donantes/validar-dni` | Público | Consulta identidad y mayoría de edad del DNI vía bus SOAP RENIEC |
| `POST` | `/api/v1/donantes` | Público | Registra donante voluntario con DNI/celular cifrados en AES-256-GCM y hash único |
| `GET` | `/api/v1/donantes` | `COORDINADOR`, `PERSONAL_BANCO` | Lista donantes activos con DNI y celular enmascarados |
| `GET` | `/api/v1/donantes/:donanteId` | `COORDINADOR`, `PERSONAL_BANCO` | Consulta perfil de donante con datos sensibles enmascarados |
| `PUT` | `/api/v1/donantes/:donanteId` | `COORDINADOR`, `PERSONAL_BANCO` | Actualiza contacto, banco preferido o disponibilidad para convocatorias |
| `DELETE` | `/api/v1/donantes/:donanteId` | `COORDINADOR`, `PERSONAL_BANCO` | Realiza baja lógica (`activo = false`) del donante |

### Notificaciones (`/api/v1/notificaciones`)

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/notificaciones` | `COORDINADOR`, `PERSONAL_BANCO`, `MEDICO` | Lista historial de avisos (filtros `?canal=ALERTA_PANEL|SMS|EMAIL` y `?limit=`) |
| `POST` | `/api/v1/notificaciones/verificar-caducidad` | `PERSONAL_BANCO`, `COORDINADOR` | Ejecuta de forma idempotente la revisión de vencimientos (`unidadesMarcadasVencidas`, `alertasPublicadas`) |

### Integración SOAP 1.1 y Directorio UDDI

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/soap/v1/interoperabilidad?wsdl` | Público | Contrato XML WSDL 1.1 (`ValidarIdentidadReniec` y `ConsultarYReservarStockLegacy`) |
| `POST` | `/soap/v1/interoperabilidad` | Público / Interno | Endpoint SOAP 1.1 para validación RENIEC y reserva transaccional en hospitales legados |
| `GET` | `/api/v1/uddi/servicios` | Público | Directorio JSON UDDI (Páginas Blancas, Amarillas y Verdes de interoperabilidad MINSA) |

---

## 7. Vistas del frontend y sistema de diseño

### Rutas de la aplicación (`frontend/src/app/app.routes.ts`)

| Ruta | Visibilidad / Roles | Descripción funcional |
| :--- | :--- | :--- |
| `/` | Pública (`PublicLayout`) | Portada institucional, resumen de red y accesos públicos |
| `/interoperabilidad` | Pública (`PublicLayout`) | Visor de arquitectura SOAP / WSDL / UDDI |
| `/login` | Pública | Inicio de sesión con botón de ayuda `?` para autocompletar cuentas demo |
| `/donantes/registro` | Pública | Registro ciudadano en 2 pasos (validación RENIEC + contacto y grupo sanguíneo) |
| `/dashboard` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Franja resumen 2x2/4x1, stock por tipo sanguíneo y alertas de atención inmediata |
| `/emergencias` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Listado filtrable con vista Tabla dinámica / Tarjetas y paginación |
| `/emergencias/nueva` | `MEDICO` | Solicitud de emergencia con mapa Leaflet sincronizado y vista limpia de stock agotado (`409`) |
| `/emergencias/:solicitudId` | `MEDICO`, `PERSONAL_BANCO`, `COORDINADOR` | Detalle de asignación, mapa de origen/destino y acciones contextuales |
| `/inventario` | `PERSONAL_BANCO`, `COORDINADOR`, `MEDICO` | Pestañas de stock por banco y bolsas individuales con filtros y vistas |
| `/inventario/nueva` | `PERSONAL_BANCO` | Alta de bolsa con mapa sincronizado, selector de fecha `<app-date-picker>` y cálculo `+42` días |
| `/trazabilidad`, `/trazabilidad/:unidadId` | `COORDINADOR`, `PERSONAL_BANCO` | Búsqueda por código/bolsa, resumen, línea de tiempo y descargas PDF / Excel CSV |
| `/donantes` | `COORDINADOR`, `PERSONAL_BANCO` | Padrón de donantes activos con filtros, vista Tabla/Tarjetas y menú contextual de baja |
| `/notificaciones` | `COORDINADOR`, `PERSONAL_BANCO`, `MEDICO` | Registro de avisos multicanal y botón **"Revisar vencimientos"** |

### Sistema de diseño y componentes propios (`shared/ui/`)

- **Paleta oficial:** Amarillo `#F7CC51` (`--brand-yellow`), Turquesa `#3AA1B3` / `#2A8191` (`--brand-turquoise` / `--brand-turquoise-dark`), Arena `#D3C7A5` (`--brand-sand`), Carbón `#221E1E` (`--brand-ink`), Canvas `#FAF8F2` (`--bg-canvas`) y Peligro `#C9353F` (`--state-danger`).
- **Tipografía:** `Nunito` (`500` a `900`, escala base `112%` en desktop y `106%` bajo `480px`), con `tabular-nums` en códigos, conteos y fechas.
- **Componentes reutilizables en `frontend/src/app/shared/ui/` (cero dependencias externas de UI):**
  - `custom-select` (`<app-custom-select>`): reemplazo accesible con teclado para eliminar cualquier `<select>` nativo.
  - `date-picker` (`<app-date-picker>`): calendario propio con detección automática de espacio superior/inferior/lateral (`placement="auto"`), eliminando `<input type="date">`.
  - `confirm-modal` (`<app-confirm-modal>`): confirmación con bloqueo de scroll (`ScrollLockService`), soporte para tono `neutral`, `primary`, `danger` y modo centrado `dark` con ícono de salida para cerrar sesión.
  - `success-modal` (`<app-success-modal>`): resumen modal tras operaciones completadas.
  - `status-indicator` (`<app-status-indicator>`), `barcode-card` (`<app-barcode-card>`), `empty-state` (`<app-empty-state>`), `inline-alert` (`<app-inline-alert>`), `page-header` (`<app-page-header>`) y `red-bancos-map` (`<app-red-bancos-map>` sobre Leaflet).
- **Motor de tablas dinámicas (`core/utils/dynamic-table.util.ts`):** reordenamiento de columnas por Drag & Drop, redimensionado manual con doble clic para restaurar ancho, ordenamiento por columna, paginación (`5 / 10 / 20`), alternancia Tabla / Tarjetas y persistencia en `localStorage` por vista.
- **Responsividad móvil y tablet:** cajón móvil de `100dvh` con `env(safe-area-inset-bottom)`, `overflow-x: clip`, grillas adaptables hasta `360px` de ancho, inputs `>= 16px` en móvil y overlays acotados al viewport.

---

## 8. Reglas de negocio clave y datos iniciales (Seed)

- **Vigencia de 42 días y zona horaria Perú:** toda bolsa de sangre total tiene una caducidad exacta de `fechaExtraccion + 42 días`. Tanto el cálculo de días restantes como el corte diario del seed y de alertas operan con `America/Lima` (`UTC-5` / `PET`). Al registrar una bolsa (`POST /api/v1/inventario/unidades`), si ya superó los 42 días se rechaza con HTTP `422`.
- **Revisión idempotente de vencimientos (`POST /api/v1/notificaciones/verificar-caducidad`):**
  - Las unidades en estado `Disponible` con `diasRestantes < 0` pasan automáticamente a estado `Caducada` dentro de una transacción GORM que inserta el evento `VENCIMIENTO_AUTOMATICO_UNIDAD` (`UsuarioID: SYSTEM_EXPIRATION`) en `audit_logs`, y emite una sola alerta `[ROJO]` si no existía previamente.
  - Las unidades `Disponible` con `0 <= diasRestantes <= 7` conservan estado `Disponible` y emiten alerta preventiva (`[ROJO]` si `<= 3` días, `[AMARILLO]` entre `4` y `7` días) a lo sumo una vez por día calendario de Perú y severidad, evitando alertas duplicadas al ejecutar el botón repetidamente.
- **Validación RENIEC (`ValidarIdentidadReniec`):**
  - **DNIs de prueba fijos en `PadronReniecSimulado`:** `76543210`, `71234567`, `72345678`, `45678901`, `48901234`, `70112233` (mayores de edad), `61112222` (`MayorEdad: false`, rechazo de menor de edad con HTTP `422`), y los centinelas `99999999` / `00000000` (HTTP `404` no encontrado).
  - **Cualquier otro DNI numérico de 8 dígitos (`^\d{8}$`):** genera de forma determinística (`fnv.New64a()`) un ciudadano peruano mayor de edad (`20–52` años) con nombre y apellidos consistentes entre la consulta y el registro posterior.

### Volúmenes sembrados inicialmente (`backend/internal/database/postgres.go`)

El seeder es idempotente y calcula todas las fechas relativas al día actual en Perú:

| Entidad / Tabla | Cantidad sembrada | Desglose exacto |
| :--- | :---: | :--- |
| `bancos_sangre` | `4` | `HOSP-MINSA-01`, `HOSP-ESSALUD-04` (SOAP legado), `HOSP-MINSA-02`, `CLIN-PRIV-01` |
| `usuarios_personal` | `3` | 1 `MEDICO`, 1 `PERSONAL_BANCO`, 1 `COORDINADOR` |
| `solicitudes_emergencia` | `20` | `5` `Reservada`, `3` `En Espera de Donantes`, `8` `Atendida`, `4` `Cancelada` |
| `unidades_sangre` | `50` | `30` `Disponible` (`24` vigentes, `4` por vencer en `2–6` días, `2` ya vencidas para probar el job), `8` `Reservada`, `8` `Transfundida`, `4` `Caducada` |
| `solicitud_unidades` | `16` | `8` vínculos de bolsas reservadas + `8` de bolsas transfundidas |
| `donantes` | `18` | `DON-2026-4401` a `DON-2026-4418` en los 4 hospitales y los 8 grupos sanguíneos |
| `audit_logs` | `82` | `50` ingresos + `18` reservas + `8` transfusiones + `2` liberaciones por cancelación + `4` vencimientos automáticos |
| `notificacion_logs` | `18` | Distribución inicial en `ALERTA_PANEL`, `SMS` y `EMAIL` |

---

## 9. Variables de entorno, ejecución local, pruebas y despliegue

### Variables de entorno del Backend (`backend/internal/config/config.go`)

| Variable | Obligatoria en prod | Valor por defecto en local | Descripción |
| :--- | :---: | :--- | :--- |
| `PORT` | Automática en Render | `8080` | Puerto HTTP de escucha del servidor Go |
| `APP_ENV` | Sí (`production`) | `development` | Entorno de ejecución |
| `GIN_MODE` | Sí (`release`) | `debug` | Modo de ejecución de Gin |
| `TZ` | Recomendada | `America/Lima` | Zona horaria del contenedor |
| `DATABASE_URL` | Sí (vía Render DB) | `""` | Cadena completa `postgres://...`; añade `sslmode=require` y `TimeZone=America/Lima` en hosts remotos si faltan |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSLMODE` | Solo local sin `DATABASE_URL` | `localhost`, `5432`, `bloodlink`, `bloodlink_secret_2026`, `bloodlink_db`, `disable` | Parámetros individuales de conexión PostgreSQL |
| `DB_MAX_OPEN_CONNS`, `DB_MAX_IDLE_CONNS`, `DB_CONN_MAX_LIFETIME_MIN` | No | `20`, `10`, `30` | Tuning del pool de conexiones `sql.DB` |
| `JWT_SECRET` | Sí | Clave de desarrollo | Secreto HMAC-SHA256 para firmar tokens JWT |
| `JWT_EXPIRATION_HOURS` | No | `8` | Vigencia del token JWT en horas |
| `AES_KEY_HEX` | Sí (64 hex chars / 32 bytes) | `0123456789abcdef...` (32 bytes hex) | Llave AES-256-GCM para cifrado de DNI y celular de donantes |
| `CORS_ORIGINS` (o `CORS_ALLOWED_ORIGINS`) | Sí | `http://localhost:4200,http://localhost:8080` | Orígenes CORS permitidos separados por coma (expone `Content-Disposition`) |
| `SOAP_ENDPOINT_URL` | No | `http://localhost:$PORT/soap/v1/interoperabilidad` | Endpoint loopback del bus SOAP embebido |

### Ejecución en local

**Opción A — Stack completo con Docker Compose:**

```bash
docker compose up --build
```

- Frontend disponible en `http://localhost:4200`
- Backend REST/SOAP disponible en `http://localhost:8080` (`GET /health`)

**Opción B — Servicios por separado (desarrollo):**

```bash
# 1. Levantar solo PostgreSQL en Docker (opcional si ya tienes Postgres local)
docker compose up -d postgres

# 2. Iniciar Backend Go
cd backend
go run ./cmd/api/main.go

# 3. Iniciar Frontend Angular en otra terminal
cd frontend
npm install
npm start
```

### Compilación y ejecución de pruebas

**Backend (`backend/`):** cuenta con **13 archivos `*_test.go`** distribuidos en los módulos `auth`, `donantes`, `emergencias`, `integracion`, `inventario`, `notificaciones` y `reportes`.

```bash
cd backend
go build ./...
go test ./...
```

**Frontend (`frontend/`):** cuenta con **16 archivos `*.spec.ts` (49 pruebas unitarias en Vitest)** y presupuesto máximo de `4 kB` por estilo de componente.

```bash
cd frontend
npm run build
npx ng test --watch=false
```

### Despliegue en producción (Render + Vercel)

1. **Backend + PostgreSQL en Render (`render.yaml`):**
   - Importa el repositorio como **Blueprint** en Render; `render.yaml` provisiona la base PostgreSQL `bloodlink-db` (`plan: free`) y el servicio web Docker `bloodlink-backend` (`dockerfilePath: ./backend/Dockerfile`, `healthCheckPath: /health`), generando `JWT_SECRET` y conectando `DATABASE_URL` automáticamente.
   - Verifica en el panel de Render que `CORS_ORIGINS` incluya la URL definitiva asignada por Vercel a tu frontend.
2. **Frontend en Vercel (`frontend/vercel.json`):**
   - Crea el proyecto apuntando al repositorio con **Root Directory** = `frontend`.
   - Vercel ejecutará `npm run build`, publicará `dist/frontend/browser` y enrutará `/api/:path*`, `/soap/:path*` y `/health` hacia `https://bloodlink-backend-f70s.onrender.com/...` con respaldo SPA `/(.*) -> /index.html`.
   - Si despliegas otra instancia del backend en Render, actualiza únicamente las 3 URLs destino en `frontend/vercel.json` y el `CORS_ORIGINS` del backend.
