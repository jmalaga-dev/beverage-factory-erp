import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'

// Un grupo del menu principal: un titulo clickeable que despliega sus
// paginas. Se resalta (con el color del grupo) si la ruta actual pertenece
// a este grupo.
function MenuCategoria({ titulo, clave, links }) {
  const [abierto, setAbierto] = useState(false)
  const contenedorRef = useRef(null)
  const location = useLocation()
  const activa = links.some((l) => l.to === location.pathname)

  useEffect(() => {
    function alClickFuera(e) {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target)) {
        setAbierto(false)
      }
    }
    document.addEventListener('mousedown', alClickFuera)
    return () => document.removeEventListener('mousedown', alClickFuera)
  }, [])

  // El color del grupo (6.9) va como variable CSS: App.css pinta con ella
  // el punto del titulo, el subrayado del grupo activo y el link activo.
  return (
    <span ref={contenedorRef}
      className={'menu-grupo' + (activa ? ' menu-grupo--activa' : '')}
      style={{ '--grupo': `var(--grupo-${clave})` }}
      onMouseEnter={() => setAbierto(true)}
      onMouseLeave={() => setAbierto(false)}>
      <button type="button" className="menu-grupo__titulo" onClick={() => setAbierto(!abierto)}>
        {titulo} {abierto ? '▴' : '▾'}
      </button>
      {abierto && (
        <ul className="menu-grupo__lista">
          {links.map((l) => (
            <li key={l.to}>
              {/* Separador visual entre subgrupos de un mismo menu (ej. el
                  flujo de producir vs. los ajustes/cierre sobre lo producido) */}
              {l.separador && <hr />}
              <NavLink to={l.to} onClick={() => setAbierto(false)}>
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}

export default MenuCategoria
