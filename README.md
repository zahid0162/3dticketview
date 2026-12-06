# StadiaCraft 3D — Embeddable 3D Stadium Builder & Ticket Booking SDK

**StadiaCraft 3D** is an interactive WebGL/Three.js stadium designer and 3D seat-selection platform. It provides two core views—an **Admin Drag-and-Drop Stadium Builder** and a **3D User Ticket Selection View**—plus a framework-agnostic JavaScript SDK and iframe bridge so any ticket booking platform can embed and control it inside any HTML/CSS/JS application.

---

## Key Features

- **3D Ticket Booking View (`mountViewer` / `?embed=viewer`)**
  - Procedural 3D stadium architecture: football pitch, basketball court, concert stage with catwalk & LED backdrop, or baseball/cricket oval; multi-tier stepped concrete risers; safety balustrades; roof canopies; and floodlight towers.
  - High-performance `THREE.InstancedMesh` bucket seats (renders thousands of seats smoothly in a single draw call) with O(1) raycast picking and hover tooltips.
  - **First-Person Sightline Preview**: Buyers can preview the 3D view directly from any selected seat looking toward center field or stage.
  - Camera presets (`overview`, `sideline`, `endzone`, `topdown`), price-tier filtering, "Best 2 Seats" finder, and slide-over reservation drawer.
- **Admin Drag-and-Drop Stadium Builder (`mountAdmin` / `?embed=admin`)**
  - Choose stadium shell shapes (`oval`, `rectangle`, `horseshoe`, `octagon`, `amphitheater`), center surface (`football`, `basketball`, `concert`, `baseball`), roof style, and lighting (`night-floodlight`, `daylight`, `sunset`).
  - Interactive 2D CAD Blueprint canvas: drag & drop section templates, draw custom sections directly around the field, move/resize/rotate sections with live 3D synchronization.
  - Configure per-section rows, seats per row (row capacity), upper-row fan-out taper, walkway aisles, arc curvature, base elevation, rake slope angle, and ticket pricing.
  - JSON export/import and `localStorage` persistence for standalone testing.

---

## Project Structure

```text
src/
├── components/
│   ├── AdminBuilder.tsx        # Admin drag-and-drop stadium configurator
│   ├── BlueprintCanvas.tsx     # 2D SVG CAD canvas (drag, draw, move, resize, rotate)
│   ├── EmbedDocsView.tsx       # Built-in SDK snippets & live DOM mount sandbox
│   ├── StadiumCanvas.tsx       # React wrapper around Stadium3DEngine
│   └── TicketBookingView.tsx   # End-user 3D seat selection & checkout UI
├── data/
│   └── presets.ts              # Bowl generator & built-in stadium presets
├── embed/
│   └── Stadium3DSDK.tsx        # Public SDK (mountAdmin, mountViewer, createStadium)
├── three/
│   ├── Stadium3DEngine.ts      # WebGL renderer, lighting, damped camera, raycasting
│   ├── proceduralTextures.ts   # Canvas2D field, court, stage, LED & ground textures
│   └── stadiumBuilder.ts       # Procedural 3D stadium & InstancedMesh seat builder
├── types/
│   └── stadium.ts              # TypeScript interfaces (StadiumConfig, SelectedSeat, etc.)
└── utils/
    └── seatMath.ts             # Shared 2D/3D seat coordinate & occupancy math
```

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start local dev server on port 3000
npm run dev

# 3. Type-check and create production build
npm run lint
npm run build
```

---

## Deploying to Cloudflare Pages

You can deploy StadiaCraft 3D to **Cloudflare Pages** either as a hosted embed service (using `?embed=viewer` / `?embed=admin` iframes) or while also serving standalone JS/CSS assets for `<script>` embedding.

### Option A: Deploy via Cloudflare Pages Git Integration (Recommended)

1. Push this repository to **GitHub** or **GitLab**.
2. Open the **Cloudflare Dashboard** -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Select your repository and configure the build settings:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Under **Environment variables**, set:
   - `NODE_VERSION` = `20`
5. Click **Save and Deploy**. Your app will be live at `https://<your-project>.pages.dev`.

### Option B: Deploy Directly from CLI with Wrangler

```bash
npm install
npm run build
npx wrangler pages deploy dist --project-name=stadiacraft-3d
```

### Built-in Production Files for Cloudflare Pages

This repository is already configured for private-code hosting on Cloudflare Pages:

- `vite.config.ts`: Disables production source maps (`sourcemap: false`) and splits Three.js into a cached vendor chunk.
- `public/_headers`: Configures `Content-Security-Policy: frame-ancestors *;` (restrict this to client domains in production), CORS headers for `/sdk.js`, and immutable caching for `/assets/*`.
- `public/_redirects`: Adds `/* /index.html 200` SPA fallback routing.
- `public/sdk.js`: Lightweight public wrapper script that gives external developers clean JS methods (`Stadium3D.mountViewer`, `Stadium3D.mountAdmin`, `focusSection`, `setConfig`, etc.) while keeping 100% of your 3D engine and builder code private inside the Cloudflare Pages iframe.

> **Security Tip:** In `public/_headers`, replace `*` in `Content-Security-Policy: frame-ancestors *;` with your authorized customer domains (e.g., `Content-Security-Policy: frame-ancestors 'self' https://tickets.client.com;`).

---

## How Developers Integrate This Library

### Method 1: Private-Host Script Wrapper (`sdk.js`) — Recommended

Developers include one lightweight `<script>` tag from your Cloudflare Pages URL and get full JavaScript methods without any access to your source code:

#### 1. Admin Drag-and-Drop Stadium Builder

```html
<div id="admin-stadium-root" style="width: 100%; height: 760px;"></div>

<script src="https://your-project.pages.dev/sdk.js"></script>
<script>
  const admin = Stadium3D.mountAdmin('#admin-stadium-root', {
    config: existingStadiumFromDb, // optional
    onChange: (draftConfig) => {
      console.log('Draft sections:', draftConfig.sections.length);
    },
    onSave: async (finalConfig) => {
      await fetch('/api/stadiums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalConfig),
      });
    },
  });
</script>
```

#### 2. User 3D Ticket Selection View

```html
<div id="ticket-viewer-root" style="width: 100%; height: 680px;"></div>

<script src="https://your-project.pages.dev/sdk.js"></script>
<script>
  const viewer = Stadium3D.mountViewer('#ticket-viewer-root', {
    config: eventStadiumConfig, // stadium layout + live occupiedSeats from your DB
    hideCheckout: true,         // set true when using your own cart / Stripe checkout
    onSeatSelect: (seats) => {
      console.log('Selected seats:', seats);
    },
    onBookingComplete: (summary, updatedConfig) => {
      console.log('Reservation confirmed:', summary);
    },
  });

  // Programmatic camera & inventory control:
  // viewer.focusSection('sec-l-0');
  // viewer.setCameraPreset('sideline'); // 'overview' | 'sideline' | 'endzone' | 'topdown'
  // viewer.setConfig(updatedConfigFromWebSocket);
</script>
```

### Method 2: Direct Iframe + `postMessage`

Once deployed to `https://your-project.pages.dev`, any HTML/CSS site can also embed the raw iframe routes directly (`/?embed=admin` and `/?embed=viewer&hideCheckout=1`) and exchange `postMessage` events (`STADIUM3D_READY`, `STADIUM3D_SET_CONFIG`, `STADIUM3D_SEAT_SELECT`, `STADIUM3D_BOOKING_COMPLETE`, `STADIUM3D_SAVE`, `STADIUM3D_CHANGE`).

---

### Method 3: Direct JS/DOM Mounting (Without Iframe)

If you want developers to embed directly into `<div id="stadium-root"></div>` **without an iframe** and call imperative JS methods (`viewer.focusSection(...)`, `viewer.setConfig(...)`, `admin.getConfig()`), build a standalone UMD/ES bundle and serve it from Cloudflare Pages.

#### Step 1: Add `src/lib.ts` and `vite.lib.config.ts`

Create `src/lib.ts`:
```ts
import './index.css';
import { Stadium3DSDK, registerGlobalStadiumSDK } from './embed/Stadium3DSDK';

registerGlobalStadiumSDK();

export * from './types/stadium';
export { Stadium3DSDK };
export default Stadium3DSDK;
```

Create `vite.lib.config.ts`:
```ts
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: 'public/sdk',
    emptyOutDir: true,
    lib: {
      entry: path.resolve(__dirname, 'src/lib.ts'),
      name: 'Stadium3D',
      fileName: (format) => `stadiacraft.${format}.js`,
      formats: ['es', 'umd'],
    },
  },
});
```

Build the SDK into `public/sdk/` before running `npm run build`:
```bash
npx vite build --config vite.lib.config.ts
npm run build
```

When deployed to Cloudflare Pages, the SDK is publicly served at:
- `https://your-project.pages.dev/sdk/stadiacraft.umd.js`
- `https://your-project.pages.dev/sdk/stadiacraft.es.js`
- `https://your-project.pages.dev/sdk/style.css` (or `stadiacraft.css` depending on Vite output)

#### Step 2: Use in Any Plain HTML / CSS Website

```html
<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="https://your-project.pages.dev/sdk/stadiacraft.css" />
    <style>
      #stadium-booking { width: 100%; height: 680px; }
    </style>
  </head>
  <body>
    <div id="stadium-booking"></div>

    <script src="https://your-project.pages.dev/sdk/stadiacraft.umd.js"></script>
    <script>
      // Load event + linked stadium config from your platform backend
      fetch('/api/events/42/seating-map')
        .then((r) => r.json())
        .then((eventConfig) => {
          const viewer = window.Stadium3D.mountViewer('#stadium-booking', {
            config: eventConfig,
            onSeatSelect: (seats) => {
              console.log('Selected seats:', seats);
            },
            onBookingComplete: (summary, updatedConfig) => {
              console.log('Order confirmed:', summary);
            },
          });

          // Control camera programmatically from your own buttons
          // viewer.focusSection('sec-l-0');
          // viewer.setCameraPreset('sideline');
        });
    </script>
  </body>
</html>
```

---

## Complete SDK API Reference

### `Stadium3D.mountAdmin(target, options)`

Mounts the drag-and-drop 3D stadium designer inside any DOM selector or `HTMLElement`.

- **Parameters:**
  - `target: string | HTMLElement` — CSS selector (e.g. `'#admin-root'`) or DOM element.
  - `options.config?: StadiumConfig` — Initial stadium configuration to edit. Defaults to preset #1.
  - `options.onChange?: (config: StadiumConfig) => void` — Fired on every blueprint drag, section edit, or shape change.
  - `options.onSave?: (config: StadiumConfig) => void` — Fired when the admin clicks **Save Stadium**.
- **Returns `AdminEmbedHandle`:**
  - `getConfig(): StadiumConfig` — Returns the current draft configuration JSON.
  - `setConfig(config: StadiumConfig): void` — Replaces the active stadium configuration.
  - `destroy(): void` — Unmounts the React tree and disposes WebGL resources.

### `Stadium3D.mountViewer(target, options)`

Mounts the interactive 3D ticket booking view inside any DOM selector or `HTMLElement`.

- **Parameters:**
  - `target: string | HTMLElement` — CSS selector or DOM element.
  - `options.config?: StadiumConfig` — Stadium + event configuration including `occupiedSeats`.
  - `options.onSeatSelect?: (seats: SelectedSeat[]) => void` — Fired whenever the user selects or deselects seats.
  - `options.onBookingComplete?: (summary: BookingSummary, updatedConfig: StadiumConfig) => void` — Fired when the user confirms a reservation.
- **Returns `ViewerEmbedHandle`:**
  - `getConfig(): StadiumConfig` — Returns the current stadium configuration.
  - `setConfig(config: StadiumConfig): void` — Updates the 3D stadium in-place (ideal for pushing real-time sold seats over WebSockets).
  - `getSelectedSeats(): SelectedSeat[]` — Returns currently selected seats.
  - `focusSection(sectionId: string): void` — Smoothly flies the 3D camera to the specified section.
  - `previewFromSeat(seat: SelectedSeat): void` — Moves the camera to eye level at that seat to preview the sightline.
  - `setCameraPreset(preset: 'overview' | 'sideline' | 'endzone' | 'topdown'): void` — Glides to a predefined camera angle.
  - `destroy(): void` — Disposes the WebGL renderer and event listeners.

### Helper Methods

- `Stadium3D.createStadium(shape, eventType, name): StadiumConfig` — Generates a ready-to-edit stadium configuration for any shape (`'oval' | 'rectangle' | 'horseshoe' | 'octagon' | 'amphitheater'`) and surface (`'football' | 'basketball' | 'concert' | 'baseball'`).
- `Stadium3D.getPresets(): StadiumConfig[]` — Returns copies of the built-in stadium presets.

---

## Ticket Booking Platform Integration Blueprint

To connect **Admin Stadium Creation** and **Event Ticket Booking** in your own backend:

### 1. Recommended Database Tables

1. **`stadiums`**: `id`, `name`, `config_json`
2. **`events`**: `id`, `stadium_id` (FK -> `stadiums.id`), `event_title`, `event_date`, `currency`, `price_overrides_json`
3. **`event_bookings`**: `id`, `event_id`, `seat_key`, `status` (`'held' | 'sold'`), `user_id`
   - Add a **UNIQUE constraint** on `(event_id, seat_key)` to prevent double-booking under concurrent requests.

### 2. Seat Key Format

Every seat has a deterministic key:
```text
${sectionId}:${row}:${seatNumber}
```
Example: `"sec-l-0:3:12"` (Section `sec-l-0`, Row `3`, Seat `12`).

### 3. Production Occupancy Rule

When saving a stadium from `mountAdmin`, set `demoOccupancy: 0` on all sections so only real records from your `event_bookings` table appear as sold:

```js
const productionConfig = {
  ...savedAdminConfig,
  sections: savedAdminConfig.sections.map((sec) => ({
    ...sec,
    demoOccupancy: 0,
  })),
};
```

When serving the seating map for an event (`GET /api/events/:eventId/seating-map`), merge the stadium layout with the event's metadata and live booked seats:

```js
const eventSeatingPayload = {
  ...stadium.config_json,
  eventTitle: event.title,
  eventDate: event.date,
  currency: event.currency,
  occupiedSeats: bookedSeatKeysFromDb, // e.g. ["sec-l-0:3:12", "sec-l-0:3:13"]
};
```

---

## `StadiumConfig` JSON Schema

```ts
interface StadiumConfig {
  id: string;
  name: string;
  venueLocation: string;
  eventTitle: string;
  eventDate: string;
  currency: string; // e.g. "USD", "EUR", "GBP"
  shape: 'oval' | 'rectangle' | 'horseshoe' | 'octagon' | 'amphitheater';
  eventType: 'football' | 'basketball' | 'concert' | 'baseball';
  roofType: 'none' | 'cantilever' | 'bowl-halo' | 'partial';
  lightingMode: 'night-floodlight' | 'daylight' | 'sunset';
  fieldScale: number;
  categories: Record<
    'vip' | 'premium' | 'standard' | 'economy' | 'accessible',
    { label: string; color: string; price: number }
  >;
  sections: StadiumSection[];
  occupiedSeats: string[]; // ["sectionId:row:seatNumber"]
  updatedAt: string;
}

interface StadiumSection {
  id: string;
  name: string;
  code: string;
  tier: 1 | 2 | 3;
  category: 'vip' | 'premium' | 'standard' | 'economy' | 'accessible';
  price: number;
  color?: string;
  x: number;              // World X position in meters (-90..90)
  z: number;              // World Z position in meters (-75..75)
  rotation: number;       // Yaw in radians (local -Z faces center field)
  width: number;          // Row span in meters
  depth: number;          // Front-to-back depth in meters
  curvature: number;      // 0 = straight block, 0..1 = curved arc
  rows: number;           // Number of rows
  seatsPerRow: number;    // Base seat capacity per row
  rowTaper: number;       // Extra seats added per upper row
  baseElevation: number;  // Starting height in meters
  slopeAngle: number;     // Rake angle in degrees
  aisleFrequency: number; // Walkway gap every N seats (0 = none)
  demoOccupancy: number;  // 0..0.95 (set to 0 in production)
}
```
