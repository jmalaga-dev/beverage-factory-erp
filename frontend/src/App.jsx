import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import './App.css'
import MenuCategoria from './componentes/MenuCategoria'
import LimiteError from './componentes/LimiteError'
import { FechaGlobalProvider, useFechaGlobal } from './componentes/FechaGlobal'
import PanelSaldos from './componentes/PanelSaldos'
import { hoyISO } from './fechas'
import PaginaClientes from './paginas/PaginaClientes'
import PaginaCompras from './paginas/PaginaCompras'
import PaginaCatalogos from './paginas/PaginaCatalogos'
import PaginaProveedores from './paginas/PaginaProveedores'
import PaginaJornadas from './paginas/PaginaJornadas'
import PaginaProduccionIntermedia from './paginas/PaginaProduccionIntermedia'
import PaginaProduccionTerminada from './paginas/PaginaProduccionTerminada'
import PaginaRecetas from './paginas/PaginaRecetas'
import PaginaSimulacion from './paginas/PaginaSimulacion'
import PaginaVentas from './paginas/PaginaVentas'
import PaginaPagos from './paginas/PaginaPagos'
import PaginaGastos from './paginas/PaginaGastos'
import PaginaTransferencias from './paginas/PaginaTransferencias'
import PaginaDeudas from './paginas/PaginaDeudas'
import PaginaAbsorcion from './paginas/PaginaAbsorcion'
import PaginaMermas from './paginas/PaginaMermas'
import PaginaDevoluciones from './paginas/PaginaDevoluciones'
import PaginaCierreSemanal from './paginas/PaginaCierreSemanal'
import PaginaProrrateo from './paginas/PaginaProrrateo'
import PaginaActivos from './paginas/PaginaActivos'
import PaginaBalance from './paginas/PaginaBalance'
import PaginaComparativaBalances from './paginas/PaginaComparativaBalances'

// Grupos del menu principal: agrupan las paginas por su lugar en el
// flujo del negocio, en vez de una lista plana de 11 links. La `clave` elige
// el color del grupo (--grupo-<clave> en index.css, mejora 6.9).
const categorias = [
  { titulo: 'Configurar', clave: 'configurar', links: [
    { to: '/catalogos', label: 'Catálogos' },
    { to: '/proveedores', label: 'Proveedores' },
    { to: '/activos', label: 'Activos' },   // registro de bienes, no un cierre
  ] },
  { titulo: 'Producción', clave: 'produccion', links: [
    // Subgrupo 1: el flujo de producir (de la compra al lote terminado).
    { to: '/compras', label: 'Compras' },
    { to: '/jornadas', label: 'Jornadas' },
    { to: '/recetas', label: 'Recetas' },
    { to: '/simulacion', label: 'Simulación' },   // antes de producir: ¿conviene?
    { to: '/produccion-intermedia', label: 'Prod. Intermedia' },
    { to: '/produccion-terminada', label: 'Prod. Terminada' },
    // Subgrupo 2: ajustes y cierre sobre lo ya producido (separador visual).
    { to: '/absorcion', label: 'Absorción', separador: true },
    { to: '/mermas', label: 'Mermas' },     // ajuste de inventario
    { to: '/cierre-semanal', label: 'Cierre producción' },
  ] },
  { titulo: 'Ventas', clave: 'ventas', links: [
    { to: '/clientes', label: 'Clientes' },
    { to: '/ventas', label: 'Ventas' },
    { to: '/devoluciones', label: 'Devoluciones y Reproceso' },  // evento post-venta
  ] },
  { titulo: 'Finanzas', clave: 'finanzas', links: [
    { to: '/pagos', label: 'Pagos' },
    { to: '/gastos', label: 'Gastos' },
    { to: '/transferencias', label: 'Transferencias' },
    { to: '/deudas', label: 'Deudas' },
  ] },
  // Cierre = el cierre de MES: prorratear gastos, tomar la foto de balance y
  // compararla con las anteriores. El cierre de PRODUCCION (asignar trabajo a
  // lo producido en la semana) vive en Producción, junto a lo que cierra.
  { titulo: 'Cierre', clave: 'cierre', links: [
    { to: '/prorrateo', label: 'Cierre de mes' },
    { to: '/balance', label: 'Balance' },
    { to: '/comparar-balances', label: 'Comparar cierres' },
  ] },
]

// Color segun la fecha elegida sea pasada, hoy, o futura (item 7). El color
// nunca es la unica pista: siempre acompaña un texto.
function estadoFecha(fechaGlobal) {
  if (!fechaGlobal) return { color: 'var(--fecha-hoy)', texto: '(vacío = hoy, como siempre)' }
  const hoy = hoyISO()
  if (fechaGlobal === hoy) return { color: 'var(--fecha-hoy)', texto: 'hoy' }
  if (fechaGlobal < hoy) return { color: 'var(--fecha-pasada)', texto: 'fecha pasada' }
  return { color: 'var(--fecha-futura)', texto: '⚠ fecha futura' }
}

// Input de la fecha global (mejora 6.10), junto al título. Si tiene valor,
// los formularios lo usan como fecha por defecto en vez de "hoy".
function FechaGlobalInput() {
  const { fechaGlobal, setFechaGlobal } = useFechaGlobal()
  const { color, texto } = estadoFecha(fechaGlobal)
  return (
    <div className="no-imprimir">
      <label style={{ fontSize: '0.9em', color }}>
        Fecha para nuevos registros:{' '}
        <input type="date" value={fechaGlobal} onChange={(e) => setFechaGlobal(e.target.value)} />
        {' '}
        <span>({texto}{fechaGlobal ? <> — <button onClick={() => setFechaGlobal('')}>usar hoy</button></> : null})</span>
      </label>
    </div>
  )
}

// Fecha global distinta de hoy: aviso fijo arriba, visible desde cualquier
// pantalla y aun con scroll, para no cargar nada con una fecha olvidada
// (la fecha ahora sobrevive a una recarga, ver FechaGlobal.jsx).
function AvisoFechaGlobal() {
  const { fechaGlobal, setFechaGlobal } = useFechaGlobal()
  if (!fechaGlobal || fechaGlobal === hoyISO()) return null
  const { texto } = estadoFecha(fechaGlobal)
  // Fondo claro fijo (no las variables de texto, que en tema claro son
  // oscuras) para que el texto negro se lea en ambos temas.
  const fondo = fechaGlobal < hoyISO() ? '#f5b942' : '#f87171'
  return (
    <div style={{
      position: 'sticky', top: 0, zIndex: 10, background: fondo, color: '#111',
      fontWeight: 'bold', padding: '0.3rem', textAlign: 'center',
    }}>
      Registrando con fecha {fechaGlobal} ({texto}), no hoy —{' '}
      <button onClick={() => setFechaGlobal('')}>volver a hoy</button>
    </div>
  )
}

function AppInterno() {
  return (
    <BrowserRouter>
      <Marco />
    </BrowserRouter>
  )
}

// El grupo del menu al que pertenece la ruta actual (o null en una ruta
// desconocida). Lo usan el menu y el marco de la pantalla para pintarse.
function grupoDe(ruta) {
  return categorias.find((c) => c.links.some((l) => l.to === ruta)) || null
}

// Encabezado + menu + pantalla. Separado de AppInterno porque necesita
// useLocation, que solo existe dentro del Router.
//
// Mejora 6.9: la pantalla toma el color de su grupo del menu. Se pasa como
// variable CSS (--grupo) en el style del <main>, y App.css la usa para el
// borde superior, la etiqueta del grupo y los titulos h2. Asi una pantalla
// no tiene que saber de que grupo es: lo decide el menu, en un solo lugar.
function Marco() {
  const location = useLocation()
  const grupo = grupoDe(location.pathname)
  const pagina = grupo?.links.find((l) => l.to === location.pathname)
  return (
    <div>
      <AvisoFechaGlobal />
      <header className="encabezado">
        <div className="encabezado__marca">
          <img src="/fabrica-v2.png" alt="" width="44" height="44" />
          <h1>Fábrica V2</h1>
        </div>
        <FechaGlobalInput />
      </header>
      <PanelSaldos />

      {/* Menú de navegación agrupado por categorías */}
      <nav className="menu">
        {categorias.map((c) => (
          <MenuCategoria key={c.titulo} titulo={c.titulo} clave={c.clave} links={c.links} />
        ))}
      </nav>

      <main className="pantalla"
        style={grupo ? { '--grupo': `var(--grupo-${grupo.clave})` } : undefined}>
        {grupo && (
          <div className="pantalla__miga no-imprimir">
            {grupo.titulo}
            {pagina.label !== grupo.titulo && <> <span aria-hidden="true">›</span> {pagina.label}</>}
          </div>
        )}
        {/* Aquí se muestra la pantalla según la ruta */}
        <Contenido />
      </main>
    </div>
  )
}

// Las rutas, envueltas en el error boundary (6.15). Va acá adentro y no en
// AppInterno porque necesita useLocation, que solo existe dentro del Router.
// La `clave` = la ruta actual: al navegar a otra pantalla el boundary se
// resetea, así una pantalla rota no deja el cartel pegado sobre las demás.
function Contenido() {
  const location = useLocation()
  return (
    <LimiteError clave={location.pathname}>
      <Routes>
        {/* La raíz no mostraba nada (no matcheaba ninguna ruta): entrar a la
            app dejaba el contenido en blanco. Va al balance, que es la vista
            de conjunto. */}
        <Route path="/" element={<Navigate to="/balance" replace />} />
          <Route path="/clientes" element={<PaginaClientes />} />
          <Route path="/compras" element={<PaginaCompras />} />
          <Route path="/catalogos" element={<PaginaCatalogos />} />
          <Route path="/proveedores" element={<PaginaProveedores />} />
          <Route path="/jornadas" element={<PaginaJornadas />} />
          <Route path="/recetas" element={<PaginaRecetas />} />
          <Route path="/simulacion" element={<PaginaSimulacion />} />
          <Route path="/produccion-intermedia" element={<PaginaProduccionIntermedia />} />
          <Route path="/produccion-terminada" element={<PaginaProduccionTerminada />} />
          <Route path="/ventas" element={<PaginaVentas />} />
          <Route path="/pagos" element={<PaginaPagos />} />
          <Route path="/gastos" element={<PaginaGastos />} />
          <Route path="/transferencias" element={<PaginaTransferencias />} />
          <Route path="/deudas" element={<PaginaDeudas />} />
          <Route path="/absorcion" element={<PaginaAbsorcion />} />
          <Route path="/mermas" element={<PaginaMermas />} />
          <Route path="/devoluciones" element={<PaginaDevoluciones />} />
          <Route path="/cierre-semanal" element={<PaginaCierreSemanal />} />
          <Route path="/prorrateo" element={<PaginaProrrateo />} />
          <Route path="/activos" element={<PaginaActivos />} />
          <Route path="/balance" element={<PaginaBalance />} />
          <Route path="/comparar-balances" element={<PaginaComparativaBalances />} />
        {/* Cualquier otra URL (un link viejo, un error de tipeo) caía en
            blanco sin explicación. Ahora avisa y ofrece la salida. */}
        <Route path="*" element={
          <div style={{ padding: '1rem' }}>
            <h3>Esa pantalla no existe</h3>
            <p>La dirección que abriste no corresponde a ninguna pantalla. Usá el menú de arriba.</p>
          </div>
        } />
      </Routes>
    </LimiteError>
  )
}

function App() {
  return (
    <FechaGlobalProvider>
      <AppInterno />
    </FechaGlobalProvider>
  )
}

export default App