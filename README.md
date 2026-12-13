# Lumbre

Aplicación web para la **gestión operativa y digitalización del flujo de comandas** en un restaurante. Conecta en tiempo real la mesa del cliente, la sala, la recepción, la cocina y el backoffice.

> **Lumbre no es un POS tradicional:** no gestiona cobros por pasarela de pago, ni facturación fiscal, ni stock avanzado. Su foco es la comunicación ágil entre sala y cocina.

![Plano de sala en Recepción](docs/screenshots/recepcion-plano.png)

---

## Contenido

- [Lumbre](#lumbre)
  - [Contenido](#contenido)
  - [Módulos](#módulos)
  - [Capturas de pantalla](#capturas-de-pantalla)
    - [Acceso del personal](#acceso-del-personal)
    - [Cliente (mesa)](#cliente-mesa)
    - [Camarero](#camarero)
    - [Recepción](#recepción)
    - [Cocina (KDS)](#cocina-kds)
    - [Backoffice](#backoffice)
  - [Ciclo de la mesa y acceso a la carta](#ciclo-de-la-mesa-y-acceso-a-la-carta)
  - [Flujo operativo](#flujo-operativo)
  - [Stack](#stack)
  - [Arquitectura](#arquitectura)
    - [Salas](#salas)
    - [Eventos en tiempo real](#eventos-en-tiempo-real)
  - [Requisitos previos](#requisitos-previos)
  - [Instalación](#instalación)
    - [1. Clonar el repositorio](#1-clonar-el-repositorio)
    - [2. Backend](#2-backend)
    - [3. Datos de demostración (seed)](#3-datos-de-demostración-seed)
    - [4. Frontend](#4-frontend)
  - [Arranque en desarrollo](#arranque-en-desarrollo)
    - [Acceso desde el móvil o desde otra máquina](#acceso-desde-el-móvil-o-desde-otra-máquina)
  - [QR de mesa](#qr-de-mesa)
  - [Estructura del monorepo](#estructura-del-monorepo)
  - [Scripts útiles](#scripts-útiles)
  - [API](#api)
    - [Rutas públicas](#rutas-públicas)
    - [Rutas del personal (JWT)](#rutas-del-personal-jwt)
    - [Rutas del backoffice (JWT con rol `backoffice`)](#rutas-del-backoffice-jwt-con-rol-backoffice)
  - [Solución de problemas](#solución-de-problemas)
  - [Notas](#notas)
  - [Licencia](#licencia)

---

## Módulos

| Módulo                 | Ruta             | Acceso                   | Descripción                                                                        |
| ---------------------- | ---------------- | ------------------------ | ---------------------------------------------------------------------------------- |
| **Login del personal** | `/` · `/login`   | Público                  | Entrada con PIN de 4 dígitos; redirige según el rol                                |
| **Cliente (mesa)**     | `/mesa/:tableId` | QR de la mesa            | Carta por rondas, carrito, historial de pedidos, aviso a sala y petición de cuenta |
| **Camarero**           | `/camarero`      | PIN de camarero          | Confirmación de rondas, estado de mesas, comanda manual y avisos                   |
| **Recepción**          | `/recepcion`     | PIN de recepción         | Plano de mesas por zonas, estados, edición del plano, QR de mesa y cierre de turno |
| **Cocina (KDS)**       | `/cocina`        | PIN compartido de cocina | Tickets en tiempo real por rondas e ítems, incidencias y comandas terminadas       |
| **Backoffice**         | `/admin`         | PIN de administración    | Resumen del día, carta, personal, historial de turnos y configuración              |

---

## Capturas de pantalla

Las imágenes están en [`docs/screenshots`](docs/screenshots) y se generaron con los datos de demostración (`npm run seed`).

### Acceso del personal

![Login con PIN](docs/screenshots/login.png)

### Cliente (mesa)

El comensal escanea el QR y entra en la carta de su mesa. Si la mesa aún no está activa, ve el aviso de menú no disponible.

|                                                                               |                                                                                          |                                                                                |                                                                                    |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| ![Carta del cliente](docs/screenshots/cliente-carta.png) Carta por categorías | ![Carrito del cliente](docs/screenshots/cliente-carrito.png) Carrito y envío de la ronda | ![Pedidos realizados](docs/screenshots/cliente-pedidos.png) Pedidos realizados | ![Menú no disponible](docs/screenshots/cliente-no-disponible.png) Mesa sin activar |

### Camarero

|                                                                                   |                                                                         |                                                                                   |                                                                          |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Camarero: pedidos](docs/screenshots/camarero-pedidos.png) Pedidos por confirmar | ![Camarero: mesas](docs/screenshots/camarero-mesas.png) Mesas y estados | ![Camarero: comanda manual](docs/screenshots/camarero-comanda.png) Comanda manual | ![Camarero: avisos](docs/screenshots/camarero-avisos.png) Avisos de sala |

### Recepción

|                     Plano interior                      |                      Plano de terraza                       |
| :-----------------------------------------------------: | :---------------------------------------------------------: |
| ![Plano interior](docs/screenshots/recepcion-plano.png) | ![Plano de terraza](docs/screenshots/recepcion-terraza.png) |

|                     Detalle de mesa                     |                 Modo edición del plano                  |
| :-----------------------------------------------------: | :-----------------------------------------------------: |
| ![Detalle de mesa](docs/screenshots/recepcion-mesa.png) | ![Modo edición](docs/screenshots/recepcion-edicion.png) |

|                             Confirmación del QR                             |                      Tarjeta QR en PDF                      |
| :-------------------------------------------------------------------------: | :---------------------------------------------------------: |
| ![Confirmar generación del QR](docs/screenshots/recepcion-qr-confirmar.png) | ![Tarjeta QR de la mesa](docs/screenshots/recepcion-qr.png) |

### Cocina (KDS)

|                         En cocina                         |                           Terminadas                           |
| :-------------------------------------------------------: | :------------------------------------------------------------: |
| ![Tablero de cocina](docs/screenshots/cocina-tablero.png) | ![Comandas terminadas](docs/screenshots/cocina-terminadas.png) |

### Backoffice

|                        Resumen                         |                          Carta                           |
| :----------------------------------------------------: | :------------------------------------------------------: |
| ![Resumen del día](docs/screenshots/admin-resumen.png) | ![Gestión de la carta](docs/screenshots/admin-carta.png) |

|                           Personal                           |                     Historial de turnos                      |
| :----------------------------------------------------------: | :----------------------------------------------------------: |
| ![Gestión del personal](docs/screenshots/admin-personal.png) | ![Historial de turnos](docs/screenshots/admin-historial.png) |

|                               Configuración                                |
| :------------------------------------------------------------------------: |
| ![Configuración del restaurante](docs/screenshots/admin-configuracion.png) |

---

## Ciclo de la mesa y acceso a la carta

Cada mesa tiene un estado operativo. **La carta del QR solo funciona mientras la mesa tiene una visita abierta**: el acceso se habilita al sentar a los comensales y se bloquea al cobrar. El mismo QR impreso sirve siempre.

| Estado       | Cómo se llega                                              | Carta del QR |
| ------------ | ---------------------------------------------------------- | ------------ |
| `libre`      | Estado inicial, «Mesa lista» o cancelar una reserva        | Bloqueada    |
| `reservada`  | Recepción reserva la mesa                                  | Bloqueada    |
| `decidiendo` | Recepción sienta a los comensales o confirma la llegada    | Activa       |
| `esperando`  | Entra una ronda (del cliente, confirmada por el camarero, o comanda manual), también con la mesa ya servida | Activa       |
| `servido`    | El camarero marca la mesa como servida                     | Activa       |
| `cuenta`     | El cliente o el personal piden la cuenta                   | Activa       |
| `limpiando`  | Recepción marca la mesa como pagada                        | Bloqueada    |

```mermaid
flowchart LR
  libre --> decidiendo
  libre --> reservada
  reservada --> decidiendo
  reservada --> libre
  decidiendo --> esperando
  esperando --> servido
  esperando --> cuenta
  servido --> esperando
  servido --> cuenta
  cuenta --> limpiando
  limpiando --> libre
```

El bloqueo se aplica en el servidor: las peticiones del cliente (ronda, ayuda y cuenta) devuelven `403` si la mesa no está abierta. La pantalla del cliente se actualiza al instante cuando cambia el estado.

La API solo admite las transiciones del diagrama (`409` en cualquier otra): una mesa en `cuenta` solo sale hacia `limpiando`, que es el momento en que se registra el cobro. El estado `esperando` lo fija siempre el servidor al entrar una ronda y se difunde por socket a recepción y camarero.

«Solicitar ayuda» y «Solicitar cuenta» tienen un tiempo de espera de 5 minutos por mesa, controlado en el servidor: una segunda petición antes de ese plazo devuelve `429` y no genera otro aviso al camarero. El plazo se reinicia al pasar la mesa a `limpiando` o `libre`.

Para reservar una mesa, recepción rellena un formulario con el nombre, la hora y los comensales; la mesa solo pasa a `reservada` al confirmarlo, y el servidor rechaza con `400` una reserva sin nombre o con una hora no válida.

---

## Flujo operativo

1. Recepción coloca las mesas y los muros en las dos zonas del plano (interior y terraza) y genera la tarjeta QR de cada mesa.
2. Recepción sienta a los comensales: la mesa pasa a `decidiendo` y su carta se activa.
3. El comensal escanea el QR, abre `/mesa/:tableId` y envía una ronda. Llega aviso al camarero (`order:new` y notificación).
4. El camarero confirma la ronda y esta llega al KDS (`order:status`). También puede rechazarla o ajustar cantidades.
5. Cocina marca los ítems y completa la ronda. Sala recibe el aviso `plato_listo`.
6. El cliente puede pedir ayuda o la cuenta. Recepción y camarero ven el plano en vivo.
7. Recepción marca la mesa como pagada: la mesa pasa a `limpiando` y su carta se bloquea.
8. Al terminar el servicio, recepción finaliza el turno. El cierre guarda recaudación y productos, y queda en el historial del backoffice con exportación a PDF y Excel.

---

## Stack

| Capa               | Tecnología                                                          |
| ------------------ | ------------------------------------------------------------------- |
| Frontend           | React 19, Vite, TypeScript, Tailwind CSS v4, React Router 7, Lucide |
| PDF, Excel y QR    | jsPDF, jspdf-autotable, xlsx, qrcode                                |
| Backend            | Node.js 22 LTS, Express 5, TypeScript                               |
| Tiempo real        | Socket.io 4                                                         |
| Base de datos      | MongoDB (Atlas o local) y Mongoose                                  |
| Autenticación      | JWT con PIN hasheado (bcrypt)                                       |
| Subida de imágenes | Multer                                                              |

---

## Arquitectura

```
Cliente / Personal (React)
        │  REST  /api/*
        │  WS    Socket.io
        ▼
   Express + servidor HTTP
        │
        ├── REST: persiste las mutaciones (MongoDB)
        └── Socket.io: avisa a las salas (mesa / rol del personal)
```

**Regla de diseño:** toda mutación se persiste por HTTP. Socket.io solo propaga el cambio para que el resto de pantallas vuelvan a pedir sus datos, sin recargar.

### Salas

| Sala                                                                       | Quién entra                                            |
| -------------------------------------------------------------------------- | ------------------------------------------------------ |
| `mesa:{tableId}`                                                           | Clientes de esa mesa                                   |
| `staff:recepcion` · `staff:camarero` · `staff:cocina` · `staff:backoffice` | Personal según su rol (JWT)                            |
| `carta`                                                                    | Quien muestra la carta: cliente, camarero y backoffice |

### Eventos en tiempo real

| Evento                                   | Uso                                                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `floor:updated`                          | Plano de mesas y muros actualizado                                            |
| `table:status`                           | Cambio de estado de una mesa. Lo reciben recepción, camarero y la propia mesa |
| `tables:released`                        | Mesas en limpieza pasan a libres                                              |
| `order:new`                              | Nueva ronda desde el cliente                                                  |
| `order:status`                           | Confirmación, rechazo, envío a cocina, servido o pagado                       |
| `order:item:done`                        | Ítem marcado en el KDS                                                        |
| `order:alert`                            | Incidencia de cocina                                                          |
| `notification:new` · `notification:read` | Avisos de sala                                                                |
| `menu:updated`                           | Cambios de carta en el backoffice                                             |
| `staff:updated`                          | Cambios en el personal                                                        |
| `settings:updated`                       | Cambios en los ajustes del restaurante                                        |
| `shift:closed`                           | Cierre de turno                                                               |
| `stats:updated`                          | Los datos del resumen del día han cambiado                                    |

El catálogo completo está en `backend/src/sockets/events.ts` y su copia del cliente en `frontend/src/services/socketEvents.ts`.

---

## Requisitos previos

- **Node.js 22 LTS** (recomendado) y npm
- Una base **MongoDB** (Atlas o instancia local)
- Dos terminales (backend y frontend)

---

## Instalación

### 1. Clonar el repositorio

```bash
git clone https://github.com/KSAplay/lumbre.git
cd lumbre
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
```

Edita `backend/.env`:

```env
PORT=3000
MONGODB_URI=mongodb+srv://USUARIO:CONTRASEÑA@cluster.xxxxx.mongodb.net/lumbre?retryWrites=true&w=majority
JWT_SECRET=una-cadena-larga-aleatoria-y-secreta
```

| Variable      | Obligatorio             | Descripción                                 |
| ------------- | ----------------------- | ------------------------------------------- |
| `PORT`        | No (por defecto `3000`) | Puerto HTTP del API y de Socket.io          |
| `MONGODB_URI` | Sí                      | URI de MongoDB, con el nombre de la base    |
| `JWT_SECRET`  | Sí                      | Secreto para firmar los tokens del personal |

### 3. Datos de demostración (seed)

Hay dos cargas de demostración. **Ambas vacían las colecciones** antes de insertar los datos.

```bash
# desde backend/
npm run seed
npm run seed:apertura
```

| Comando                 | Resultado                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run seed`          | Servicio a medias: mesas ocupadas, rondas, avisos y un turno cerrado                              |
| `npm run seed:apertura` | Restaurante a punto de abrir: carta, plano y empleados, con mesas libres y sin comandas ni avisos |

**PINs de demostración** (tras el seed):

| Rol        | PIN    |
| ---------- | ------ |
| Recepción  | `1111` |
| Cocina     | `2222` |
| Camarero   | `3333` |
| Backoffice | `9999` |

### 4. Frontend

```bash
cd ../frontend
npm install
```

No hace falta configurar la dirección del backend: el frontend usa el mismo host desde el que se abre la página y el puerto **3000**. Si el backend corre en otra máquina o en otro puerto, ajusta `frontend/src/config/api.ts`.

---

## Arranque en desarrollo

Abre **dos terminales**:

```bash
# Terminal 1: API y Socket.io
cd backend
npm run dev
```

```bash
# Terminal 2: interfaz
cd frontend
npm run dev
```

Comprobaciones rápidas:

- Salud del API: [http://localhost:3000/api/health](http://localhost:3000/api/health)
- Frontend: la URL que imprime Vite (normalmente `http://localhost:5173`)

Con la carga `npm run seed` puedes probar el flujo de mesa directamente:

| URL       | Qué verás                           |
| --------- | ----------------------------------- |
| `/mesa/3` | Carta activa (mesa en `decidiendo`) |
| `/mesa/6` | Menú no disponible (mesa `libre`)   |

### Acceso desde el móvil o desde otra máquina

`npm run dev` arranca Vite con `--host`, así que la interfaz es accesible desde la red local.

1. Pon backend y frontend en marcha en el PC del restaurante o de desarrollo.
2. Conecta el dispositivo a la misma Wi-Fi.
3. Abre la URL de Vite con la IP de red del PC (por ejemplo `http://192.168.x.x:5173`).

El cliente entra por `/mesa/:tableId` y el frontend calcula la dirección del backend a partir de esa misma IP.

---

## QR de mesa

Recepción genera la tarjeta QR de cada mesa desde el plano:

1. Selecciona una mesa en `/recepcion` (fuera del modo edición).
2. Pulsa **Generar QR** y confirma.
3. Se abre un modal con el PDF de la tarjeta, listo para imprimir o descargar (`lumbre-qr-mesa-NN.pdf`).

La tarjeta lleva el logo de Lumbre, el QR en el centro y el número de la mesa. El QR apunta a `{origen de la página}/mesa/{número}?t={token}`.

Cada mesa tiene un token secreto y fijo (`qrToken`) que solo recibe el rol `recepcion`. Las peticiones del cliente lo envían en la cabecera `x-mesa-token` y el socket del cliente lo envía al conectar; sin él, o con uno que no sea el de la mesa, el servidor responde `403` y la carta muestra «Escanea el código QR de tu mesa». Por eso escribir `/mesa/N` a mano no permite pedir.

> **Importante:** el QR contiene el host desde el que abres Recepción. Para imprimir tarjetas válidas, abre Recepción con la dirección real del servidor (la IP de red en desarrollo o el dominio en producción), nunca con `localhost`; de lo contrario el móvil del cliente no podrá abrirlo.

---

## Estructura del monorepo

```
lumbre/
├── backend/                 # API Express, Socket.io y Mongoose
│   ├── src/
│   │   ├── config/          # variables de entorno y conexión a MongoDB
│   │   ├── controllers/     # lógica de cada recurso
│   │   ├── data/            # datos de demostración
│   │   ├── middleware/      # JWT, roles y subida de archivos
│   │   ├── models/          # esquemas de Mongoose
│   │   ├── routes/          # rutas bajo /api
│   │   ├── scripts/         # seeds
│   │   ├── sockets/         # registro de Socket.io y catálogo de eventos
│   │   ├── types/
│   │   └── utils/
│   ├── uploads/             # imágenes de platos y de personal (estáticas)
│   ├── .env.example
│   └── package.json
├── frontend/                # React, Vite y Tailwind
│   ├── public/              # logo (favicon.svg)
│   ├── src/
│   │   ├── components/      # UI compartida y por módulo
│   │   ├── config/          # origen del API y sesión del personal
│   │   ├── constants/
│   │   ├── hooks/
│   │   ├── services/        # llamadas HTTP y cliente Socket.io
│   │   ├── types/
│   │   ├── utils/           # formato, color, exportación a PDF/Excel y tarjeta QR
│   │   └── views/           # una vista por módulo
│   └── package.json
├── docs/
│   └── screenshots/         # capturas usadas en este README
├── .gitignore
└── README.md
```

---

## Scripts útiles

| Ubicación   | Comando                 | Descripción                                          |
| ----------- | ----------------------- | ---------------------------------------------------- |
| `backend/`  | `npm run dev`           | API en modo watch (`tsx watch`)                      |
| `backend/`  | `npm run seed`          | Reinicia la base con datos de demostración           |
| `backend/`  | `npm run seed:apertura` | Reinicia la base con el restaurante a punto de abrir |
| `frontend/` | `npm run dev`           | Vite con HMR y `--host`                              |
| `frontend/` | `npm run build`         | Comprobación de tipos y build de producción          |
| `frontend/` | `npm run lint`          | ESLint                                               |
| `frontend/` | `npm run preview`       | Sirve el build localmente                            |

---

## API

Prefijo base: `/api`. Las rutas protegidas esperan la cabecera `Authorization: Bearer <JWT>`, que se obtiene con el login por PIN.

### Rutas públicas

| Método | Ruta                   | Descripción                                         |
| ------ | ---------------------- | --------------------------------------------------- |
| `GET`  | `/health`              | Estado del API y de MongoDB                         |
| `POST` | `/auth/pin`            | Login por PIN; devuelve el JWT y la ruta de destino |
| `GET`  | `/settings/publico`    | Ajustes visibles sin sesión (formato de hora)       |
| `GET`  | `/menu`                | Carta: categorías y platos                          |
| `GET`  | `/rondas?mesa=`        | Rondas de la visita actual de una mesa (exige token de QR) |
| `GET`  | `/mesas/:id/acceso`    | Indica si la carta de la mesa está habilitada y cuándo podrá repetir ayuda y cuenta (exige token de QR) |
| `POST` | `/mesas/:id/rondas`    | El cliente envía una ronda (mesa abierta, exige token de QR) |
| `POST` | `/mesas/:id/ayuda`     | El cliente avisa a sala (mesa abierta, exige token de QR) |
| `POST` | `/mesas/:id/cuenta`    | El cliente pide la cuenta (mesa abierta, exige token de QR) |

El login por PIN se bloquea 15 minutos tras 10 PIN incorrectos seguidos desde una misma IP (`429`, «Comunícate con el administrador»). El servidor comprueba en cada petición que el empleado siga activo y toma su rol de la base de datos.

### Rutas del personal (JWT)

| Método          | Ruta                                              | Descripción                                         |
| --------------- | ------------------------------------------------- | --------------------------------------------------- |
| `GET`           | `/plano`                                          | Plano de sala, mesas y muros (recepción y camarero; el `qrToken` solo a recepción) |
| `PUT`           | `/plano`                                          | Guarda la geometría del plano, sin tocar el estado de las mesas (recepción) |
| `POST`          | `/mesas/:id/estado`                               | Cambia el estado de una mesa (recepción y camarero) |
| `POST`          | `/mesas/liberar-limpias`                          | Pasa a libres las mesas en limpieza (recepción)     |
| `POST`          | `/mesas/:id/rondas/manual`                        | Comanda manual, directa a cocina (camarero)         |
| `GET`           | `/rondas/pendientes`                              | Rondas por confirmar (camarero)                     |
| `POST`          | `/rondas/:id/confirmar` · `/rechazar`             | Confirma o rechaza una ronda (camarero)             |
| `GET`           | `/cocina/tickets`                                 | Tickets en cocina y terminados (cocina)             |
| `PATCH`         | `/rondas/:id/items/:itemId` · `/rondas/:id/alert` | Marca un plato como hecho o avisa de una incidencia (cocina) |
| `POST`          | `/rondas/:id/completar` · `/restaurar`            | Termina una ronda o la devuelve a cocina (cocina)   |
| `GET` · `PATCH` | `/avisos` · `/avisos/:id/leer`                    | Avisos de sala del día (camarero)                   |
| `POST`          | `/turnos/cerrar`                                  | Cierra el día con el PIN de recepción o admin (recepción) |

Los precios y nombres de los platos de una ronda salen siempre de la carta guardada, nunca del navegador.

### Rutas del backoffice (JWT con rol `backoffice`)

| Grupo    | Rutas                                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------------- |
| Resumen  | `GET /admin/resumen` · `GET /admin/ventas`                                                                |
| Carta    | `GET`, `POST`, `PATCH` y `DELETE /menu/categorias`; `POST`, `PATCH` y `DELETE /menu/platos`; `POST /menu/platos/:code/imagen` |
| Personal | `GET`, `POST`, `PATCH` y `DELETE /staff`; `POST /staff/cocina/pin`; `POST /staff/:id/foto`                          |
| Turnos   | `GET /turnos` y `GET /turnos/:id`                                                                         |
| Ajustes  | `GET` y `PATCH /settings`                                                                                 |

Las imágenes de platos y del personal se sirven como estáticos bajo `/uploads/...`.

---

## Solución de problemas

| Síntoma                                                        | Causa probable y solución                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| El backend no arranca y menciona `MONGODB_URI` o `JWT_SECRET`  | Falta `backend/.env`. Cópialo desde `.env.example` y rellena las variables                                                            |
| No conecta con MongoDB Atlas                                   | Añade tu IP a la lista de acceso de red de Atlas y revisa usuario y contraseña de la URI                                              |
| El login dice «No hay conexión con el servidor»                | El backend no está en marcha o el puerto 3000 está bloqueado. Revisa `http://localhost:3000/api/health`                               |
| La carta funciona en el PC pero no en el móvil                 | Abre la web con la IP de red del PC (no con `localhost`) y permite los puertos 3000 y 5173 en el firewall                             |
| El QR abre `localhost` en el móvil                             | La tarjeta se generó desde una página abierta con `localhost`. Genera de nuevo el QR abriendo Recepción con la IP de red o el dominio |
| La carta muestra «Escanea el código QR de tu mesa»             | Se abrió `/mesa/N` sin el token. Usa el QR de la tarjeta o el botón «Abrir carta» de Recepción, que ya lo incluyen                    |
| La carta muestra «El menú aún no está disponible»              | La mesa está `libre`, `reservada` o `limpiando`. Recepción debe sentar a los comensales                                               |
| Los datos de demostración no coinciden con los de las capturas | Ejecuta `npm run seed` en `backend/` (borra las colecciones)                                                                          |

---

## Notas

- No subas `backend/.env` al repositorio (ya está en `.gitignore`). Usa `.env.example` como plantilla.
- Los seeds son **destructivos**: borran notificaciones, pedidos, mesas, zonas, carta, personal y turnos antes de volver a cargar los datos de demostración.
- Este proyecto forma parte del **Proyecto Final de DAW** (IES Fernando Wirtz).

---

## Licencia

Uso académico / Proyecto Final. Todos los derechos reservados salvo indicación contraria del autor.
