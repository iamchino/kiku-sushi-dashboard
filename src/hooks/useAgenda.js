import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { agruparAgenda } from '../lib/programados'
import { cargarProgramados } from '../lib/programadosApi'

/**
 * Lee la agenda (los pedidos abiertos con horario de salida, por su horario y
 * no por el rango de fechas de la pantalla) con sus pagos adelantados.
 *   · Lee al entrar y cada vez que se llama a `recargar()`.
 *   · Con `activa` (la pestaña está a la vista) también vuelve a leer cuando
 *     cambia `senal` (Órdenes volvió a leer: tiempo real o una acción).
 */
export function useAgenda({ activa = false, senal = null } = {}) {
  const [estado, setEstado] = useState({ pedidos: [], disponible: true, error: null, cargando: true })
  const turno = useRef(0)

  const recargar = useCallback(async () => {
    const mio = ++turno.current
    const r = await cargarProgramados()
    if (mio !== turno.current) return
    setEstado({ pedidos: r.pedidos, disponible: r.disponible, error: r.error?.message || null, cargando: false })
  }, [])

  useEffect(() => { recargar() }, [recargar])
  useEffect(() => { if (activa) recargar() }, [activa, senal, recargar])

  const grupos = useMemo(() => agruparAgenda(estado.pedidos), [estado.pedidos])
  const cuantos = grupos.reduce((s, g) => s + g.pedidos.length, 0)
  return { ...estado, grupos, cuantos, recargar }
}
