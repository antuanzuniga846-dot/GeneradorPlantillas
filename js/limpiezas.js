// ==========================================
// MÓDULO DE CONTROL DE LIMPIEZAS & SINCRONIZACIÓN
// ==========================================

function obtenerLocalStorageSeguro(clave, defecto = null) {
  try {
    const val = localStorage.getItem(clave);
    return val !== null ? JSON.parse(val) : defecto;
  } catch (e) {
    console.warn(`Aviso: No se pudo leer ${clave} de localStorage:`, e);
    return defecto;
  }
}

function guardarLocalStorageSeguro(clave, datos) {
  try {
    localStorage.setItem(clave, typeof datos === "string" ? datos : JSON.stringify(datos));
  } catch (e) {
    console.warn(`Aviso: No se pudo guardar ${clave} en localStorage:`, e);
  }
}

function guardarLimpiezasLocalmente() {
  guardarLocalStorageSeguro(STORAGE_KEY_SHEET, listaLimpiezas);
}

let listaLimpiezas = obtenerLocalStorageSeguro(STORAGE_KEY_SHEET, []);
let canalRealtime = null;
let realtimeConectado = false;
let retryRealtimeTimer = null;
let intentosReconexion = 0;
let ultimaCargaSupabase = 0;
const TAMANO_PAGINA_LIMPIEZAS = 30;
const FILAS_POR_LOTE_DOM = 30;
let filasRenderizadasDOM = FILAS_POR_LOTE_DOM;
let _filtroSheetActual = "";
let _listaFiltradaActual = [];
let _primeraCargaSesion = true;
let hayMasRegistrosSupabase = true;
let cargandoMasRegistros = false;

function mapearRegistroLimpieza(item, anteriorLocal = null) {
  let enProc = "";
  if (item.en_proceso !== undefined && item.en_proceso !== null && String(item.en_proceso).trim() !== "") {
    enProc = normalizarNombreEnProceso(item.en_proceso);
  } else if (anteriorLocal && anteriorLocal.enProceso) {
    enProc = normalizarNombreEnProceso(anteriorLocal.enProceso);
  }

  if (item.soporte && String(item.soporte).trim()) {
    enProc = "";
  }

  return {
    id: item.id,
    marcaTemporal: normalizarFechaMarcaTemporal(item.marca_temporal),
    createdAt: item.created_at || (anteriorLocal ? anteriorLocal.createdAt : "") || "",
    monto: item.monto,
    agente: item.agente,
    cedula: item.cedula,
    ceroPagos: !!item.cero_pagos,
    soporte: item.soporte || "",
    categoria: item.categoria || "",
    motivo: item.motivo || "",
    enProceso: enProc
  };
}

async function cargarDatosDesdeSupabase(silencioso = false, forzar = false) {
  if (!supabaseClient) return;

  const ahora = Date.now();
  // Si Realtime está activo, espaciar descargas silenciosas a 3 min para no consumir egress innecesario.
  // Si Realtime está desconectado/bloqueado, permitir sync cada 25s.
  const limiteMinimo = realtimeConectado ? 180000 : 25000;
  if (!forzar && silencioso && ahora - ultimaCargaSupabase < limiteMinimo) {
    return;
  }
  ultimaCargaSupabase = ahora;

  try {
    const { data, error } = await supabaseClient
      .from("control_limpiezas")
      .select("id, marca_temporal, monto, agente, cedula, cero_pagos, soporte, categoria, motivo, en_proceso, created_at")
      .order("created_at", { ascending: false })
      .range(0, TAMANO_PAGINA_LIMPIEZAS - 1);

    if (!error && data) {
      hayMasRegistrosSupabase = data.length >= TAMANO_PAGINA_LIMPIEZAS;

      const nuevosRecientes = data.map(item => {
        const anteriorLocal = listaLimpiezas.find(x => x.id === item.id);
        return mapearRegistroLimpieza(item, anteriorLocal);
      });

      // Si es forzado (ej. botón sincronizar) o es el primer arranque de la sesión,
      // iniciamos limpios con el lote reciente para no acumular registros infinitos ni provocar lag
      let listaCombinada;
      if (forzar || _primeraCargaSesion) {
        listaCombinada = nuevosRecientes;
        _primeraCargaSesion = false;
      } else {
        const idsNuevos = new Set(nuevosRecientes.map(x => x.id));
        const antiguosConservados = listaLimpiezas.filter(x => !idsNuevos.has(x.id));
        listaCombinada = [...nuevosRecientes, ...antiguosConservados];
      }

      const jsonNuevo = JSON.stringify(listaCombinada);
      const jsonViejo = JSON.stringify(listaLimpiezas);

      if (jsonNuevo !== jsonViejo) {
        listaLimpiezas = listaCombinada;
        guardarLimpiezasLocalmente();
        renderizarTablaSheet(forzar);
        if (vistaActual === "estadisticas") {
          actualizarEstadisticasYTablaDinamica();
        }
      }
    }
  } catch (err) {
    if (!silencioso) console.error("Error al cargar limpiezas de Supabase:", err);
  }
}

async function cargarMasRegistrosAnteriores() {
  if (!supabaseClient || cargandoMasRegistros || !hayMasRegistrosSupabase) return;

  cargandoMasRegistros = true;
  actualizarEstadoScrollLoader(true, "⏳ Cargando registros de días anteriores...");

  try {
    const offset = listaLimpiezas.length;
    const { data, error } = await supabaseClient
      .from("control_limpiezas")
      .select("id, marca_temporal, monto, agente, cedula, cero_pagos, soporte, categoria, motivo, en_proceso, created_at")
      .order("created_at", { ascending: false })
      .range(offset, offset + TAMANO_PAGINA_LIMPIEZAS - 1);

    if (error) {
      console.warn("Error cargando más registros:", error);
      actualizarEstadoScrollLoader(false, "⚠️ Error al cargar registros anteriores. Toca para reintentar.", true);
      return;
    }

    if (!data || data.length === 0) {
      hayMasRegistrosSupabase = false;
      actualizarMensajeEstadoFooter();
      return;
    }

    if (data.length < TAMANO_PAGINA_LIMPIEZAS) {
      hayMasRegistrosSupabase = false;
    }

    let nuevosAnadidos = 0;
    data.forEach(item => {
      if (!listaLimpiezas.some(x => x.id === item.id)) {
        listaLimpiezas.push(mapearRegistroLimpieza(item));
        nuevosAnadidos++;
      }
    });

    guardarLimpiezasLocalmente();

    // Actualizar lista filtrada actual
    const filtro = (document.getElementById("filtroSheet")?.value || "").toLowerCase().trim();
    _listaFiltradaActual = listaLimpiezas.filter(row => {
      if (!filtro) return true;
      return (row.cedula || "").toLowerCase().includes(filtro) ||
             (row.agente || "").toLowerCase().includes(filtro) ||
             (row.soporte || "").toLowerCase().includes(filtro) ||
             (row.categoria || "").toLowerCase().includes(filtro) ||
             (row.motivo || "").toLowerCase().includes(filtro) ||
             (row.monto || "").toLowerCase().includes(filtro);
    });

    // Añadir al DOM de forma progresiva sin congelar el scroll ni redibujar la tabla entera
    renderizarSiguienteLoteDOM();

  } catch (e) {
    console.error("Fallo al cargar más:", e);
    actualizarEstadoScrollLoader(false, "⚠️ Error al cargar. Toca para reintentar.", true);
  } finally {
    cargandoMasRegistros = false;
  }
}

function actualizarEstadoScrollLoader(cargando, mensaje, esError = false) {
  let loader = document.getElementById("sheetScrollLoader");
  if (!loader) {
    const container = document.querySelector(".sheet-table-container");
    if (!container) return;
    loader = document.createElement("div");
    loader.id = "sheetScrollLoader";
    loader.style.cssText = "text-align: center; padding: 14px 10px; font-size: 0.85rem; cursor: pointer; user-select: none; border-top: 1px solid var(--card-border); background: rgba(0,0,0,0.1);";
    loader.onclick = () => {
      if (filasRenderizadasDOM < _listaFiltradaActual.length) {
        renderizarSiguienteLoteDOM();
      } else if (hayMasRegistrosSupabase && !cargandoMasRegistros) {
        cargarMasRegistrosAnteriores();
      }
    };
    container.appendChild(loader);
  }

  if (!mensaje) {
    loader.style.display = "none";
    return;
  }

  loader.style.display = "block";
  loader.textContent = mensaje;
  if (esError) {
    loader.style.color = "#ff8a80";
  } else {
    loader.style.color = cargando ? "#ffb74d" : "#90caf9";
  }
}

function actualizarMensajeEstadoFooter() {
  if (_filtroSheetActual) {
    actualizarEstadoScrollLoader(false, "");
    return;
  }

  const totalLocales = _listaFiltradaActual.length;
  const visibles = Math.min(filasRenderizadasDOM, totalLocales);

  if (visibles < totalLocales) {
    actualizarEstadoScrollLoader(false, `📜 Mostrando ${visibles} de ${totalLocales} limpiezas. Desliza hacia abajo para ver más...`);
  } else if (hayMasRegistrosSupabase) {
    actualizarEstadoScrollLoader(false, `📜 Mostrando ${visibles} limpiezas recientes. Desliza o toca aquí para cargar más días anteriores...`);
  } else {
    actualizarEstadoScrollLoader(false, `✅ Se ha cargado todo el historial (${totalLocales} registros).`);
  }
}

function verificarScrollInfinito(container) {
  if (_filtroSheetActual) return; // No auto-scrollear si hay filtro de texto activo

  // Se activa al estar a 220px o menos del final del scroll
  if (container.scrollTop + container.clientHeight >= container.scrollHeight - 220) {
    if (filasRenderizadasDOM < _listaFiltradaActual.length) {
      renderizarSiguienteLoteDOM();
    } else if (!cargandoMasRegistros && hayMasRegistrosSupabase && supabaseClient) {
      cargarMasRegistrosAnteriores();
    }
  }
}

let _scrollListenerIniciado = false;
let _tickingScroll = false;
function inicializarScrollInfinito() {
  if (_scrollListenerIniciado) return;
  const container = document.querySelector(".sheet-table-container");
  if (!container) return;

  _scrollListenerIniciado = true;
  container.addEventListener("scroll", () => {
    if (!_tickingScroll) {
      window.requestAnimationFrame(() => {
        verificarScrollInfinito(container);
        _tickingScroll = false;
      });
      _tickingScroll = true;
    }
  }, { passive: true });
}

async function sincronizarConSupabase() {
  if (supabaseClient) {
    await cargarUsuariosDesdeSupabase();
    await cargarDatosDesdeSupabase(false, true);
    if (vistaActual === "estadisticas") {
      actualizarEstadisticasYTablaDinamica(true);
    }
    notificar("success", "Sincronizado", "Datos actualizados desde Supabase.");
  } else {
    renderizarTablaSheet();
    if (vistaActual === "estadisticas") {
      actualizarEstadisticasYTablaDinamica();
    }
    notificar("info", "Modo Local", "Datos cargados desde almacenamiento local.");
  }
}

function actualizarDotRealtime(estado) {
  const dot = document.getElementById("dbDot");
  const text = document.getElementById("dbStatusText");
  if (!dot || !text) return;

  if (estado === "online") {
    dot.className = "db-dot";
    text.textContent = "Supabase Online";
  } else if (estado === "reconnecting") {
    dot.className = "db-dot reconnecting";
    text.textContent = "Reconectando...";
  } else if (estado === "polling") {
    dot.className = "db-dot offline";
    text.textContent = "Sync Periódico";
  } else {
    dot.className = "db-dot offline";
    text.textContent = "Modo Local";
  }
}

function programarReconexionRealtime(delayMs = 4000) {
  if (retryRealtimeTimer) clearTimeout(retryRealtimeTimer);
  actualizarDotRealtime("reconnecting");

  intentosReconexion++;
  const espera = Math.min(delayMs * Math.min(intentosReconexion, 4), 20000);

  retryRealtimeTimer = setTimeout(() => {
    console.log(`🔄 Reintentando suscribir Realtime (intento #${intentosReconexion})...`);
    suscribirRealtimeSupabase();
  }, espera);
}

function suscribirRealtimeSupabase() {
  if (!supabaseClient) return;
  try {
    if (canalRealtime) {
      try { supabaseClient.removeChannel(canalRealtime); } catch(e){}
      canalRealtime = null;
    }

    const channelId = "global_control_limpiezas_realtime";
    canalRealtime = supabaseClient
      .channel(channelId, {
        config: {
          broadcast: { self: false }
        }
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "control_limpiezas" },
        (payload) => {
          manejarEventoRealtime(payload);
        }
      )
      .on(
        "broadcast",
        { event: "en_proceso_sync" },
        (payload) => {
          try {
            const data = payload.payload || {};
            if (data && data.id) {
              const itm = listaLimpiezas.find(x => x.id === data.id);
              if (itm) {
                const nuevoEnProc = normalizarNombreEnProceso(data.enProceso || "");
                if (itm.enProceso !== nuevoEnProc) {
                  itm.enProceso = nuevoEnProc;
                  guardarLimpiezasLocalmente();

                  const tr = document.querySelector(`tr[data-row-id="${data.id}"]`);
                  if (tr) {
                    const celdaClick = tr.querySelector(".cell-cedula-click > div");
                    if (celdaClick) {
                      const badgeExistente = celdaClick.querySelector(".badge-en-proceso");
                      if (badgeExistente) badgeExistente.remove();

                      if (nuevoEnProc && !(itm.soporte && itm.soporte.trim())) {
                        const badge = document.createElement("span");
                        badge.className = "badge-en-proceso";
                        badge.title = `En proceso por ${nuevoEnProc} (Toca para desmarcar)`;
                        badge.textContent = `⏳ ${nuevoEnProc}`;
                        celdaClick.insertBefore(badge, celdaClick.firstChild);
                      }
                    }
                  } else {
                    renderizarTablaSheet();
                  }
                }
              }
            }
          } catch (e) {
            console.warn("Error en broadcast en_proceso_sync:", e);
          }
        }
      )
      .on(
        "broadcast",
        { event: "solicitar_estados_en_proceso" },
        () => {
          if (usuarioLogueado && canalRealtime) {
            const miNombre = normalizarNombreEnProceso(usuarioLogueado.nombre || usuarioLogueado.usuario);
            const misActivas = listaLimpiezas.filter(x => normalizarNombreEnProceso(x.enProceso).toLowerCase() === miNombre.toLowerCase() && !x.soporte);
            misActivas.forEach(act => {
              try {
                canalRealtime.send({
                  type: 'broadcast',
                  event: 'en_proceso_sync',
                  payload: { id: act.id, enProceso: normalizarNombreEnProceso(act.enProceso) }
                });
              } catch(e){}
            });
          }
        }
      )
      .on(
        "broadcast",
        { event: "soporte_config_sync" },
        ({ payload }) => {
          if (payload && payload.lista && typeof aplicarConfigSoporteRemota === "function") {
            aplicarConfigSoporteRemota(payload.lista);
          }
        }
      )
      .on(
        "broadcast",
        { event: "categorias_config_sync" },
        ({ payload }) => {
          if (payload && payload.lista && typeof aplicarConfigCategoriasRemota === "function") {
            aplicarConfigCategoriasRemota(payload.lista);
          }
        }
      )
      .on(
        "broadcast",
        { event: "force_app_reload" },
        ({ payload }) => {
          if (payload && payload.token && typeof aplicarSenalActualizacionGlobal === "function") {
            aplicarSenalActualizacionGlobal(payload.token, "realtime");
          }
        }
      )
      .subscribe((status, err) => {
        console.log("📡 Estado conexión Realtime Supabase:", status);
        if (status === "SUBSCRIBED") {
          realtimeConectado = true;
          intentosReconexion = 0;
          if (retryRealtimeTimer) {
            clearTimeout(retryRealtimeTimer);
            retryRealtimeTimer = null;
          }
          actualizarDotRealtime("online");

          // Sincronizar de inmediato al conectar para asegurar que no perdimos registros
          cargarDatosDesdeSupabase(true, true);

          setTimeout(() => {
            try {
              if (canalRealtime) {
                canalRealtime.send({
                  type: 'broadcast',
                  event: 'solicitar_estados_en_proceso',
                  payload: {}
                });
              }
            } catch(e){}
          }, 400);
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          realtimeConectado = false;
          actualizarDotRealtime("polling");
          programarReconexionRealtime(5000);
        }
        if (err) console.warn("Realtime error:", err);
      });
  } catch (e) {
    console.warn("Error suscribiendo realtime:", e);
    realtimeConectado = false;
    programarReconexionRealtime(5000);
  }

  iniciarPollingSincronizacion();
}

let intervalSincronizacion = null;
let _ultimoOcultamientoTab = 0;
let _ultimoCheckRegreso = 0;

function iniciarPollingSincronizacion() {
  if (intervalSincronizacion) clearInterval(intervalSincronizacion);

  // Polling inteligente orientado a bajo egress:
  // - Si Realtime está activo: respaldo suave solo cada 10 min (WebSocket ya sincroniza al instante)
  // - Si Realtime está desconectado: sync de respaldo cada 25s
  intervalSincronizacion = setInterval(async () => {
    if (!supabaseClient || document.visibilityState !== "visible") return;

    const intervaloNecesario = realtimeConectado ? 600000 : 25000;
    const tiempoDesdeUltima = Date.now() - ultimaCargaSupabase;

    if (tiempoDesdeUltima >= intervaloNecesario) {
      await cargarDatosDesdeSupabase(true, !realtimeConectado);
    }
  }, 15000);
}

// Sincronización optimizada al regresar a la pestaña (evita descargas repetidas al cambiar entre ventanas)
function alVolverAPestana() {
  if (document.visibilityState === "hidden") {
    _ultimoOcultamientoTab = Date.now();
    return;
  }
  if (document.visibilityState !== "visible" || !supabaseClient) return;

  const ahora = Date.now();
  // Evitar disparo doble entre visibilitychange y focus
  if (ahora - _ultimoCheckRegreso < 15000) return;
  _ultimoCheckRegreso = ahora;

  const realtimeActivo = Boolean(canalRealtime && canalRealtime.state === "joined" && realtimeConectado);
  if (!realtimeActivo) {
    console.log("👁️ Ventana enfocada con canal inactivo. Reconectando Realtime...");
    suscribirRealtimeSupabase();
    cargarDatosDesdeSupabase(true, false);
    if (typeof aplicarSenalActualizacionGlobal === "function") {
      (async () => {
        try {
          const { data } = await supabaseClient
            .from("usuarios_permisos")
            .select("nombre")
            .eq("usuario", "__app_force_reload__")
            .maybeSingle();
          if (data && data.nombre) aplicarSenalActualizacionGlobal(data.nombre, "startup");
        } catch (e) {}
      })();
    }
    return;
  }

  // Si Realtime ya está conectado, solo refrescar si estuvo oculta > 3 minutos y sin forzar
  const tiempoOculto = _ultimoOcultamientoTab ? (ahora - _ultimoOcultamientoTab) : 0;
  if (tiempoOculto > 180000) {
    cargarDatosDesdeSupabase(true, false);
  }
}

document.addEventListener("visibilitychange", alVolverAPestana);
window.addEventListener("focus", alVolverAPestana);

function manejarEventoRealtime(payload) {
  try {
    const { eventType, new: nuevaFila, old: viejaFila } = payload;
    console.log("📥 Evento Realtime recibido:", eventType, nuevaFila?.id || viejaFila?.id);

    if (eventType === "INSERT") {
      const existe = listaLimpiezas.some(x => x.id === nuevaFila.id);
      if (!existe) {
        const itemNuevo = {
          id: nuevaFila.id,
          marcaTemporal: normalizarFechaMarcaTemporal(nuevaFila.marca_temporal),
          monto: nuevaFila.monto,
          agente: nuevaFila.agente,
          cedula: nuevaFila.cedula,
          ceroPagos: !!nuevaFila.cero_pagos,
          soporte: nuevaFila.soporte || "",
          categoria: nuevaFila.categoria || "",
          motivo: nuevaFila.motivo || "",
          enProceso: normalizarNombreEnProceso(nuevaFila.en_proceso || "")
        };
        listaLimpiezas.unshift(itemNuevo);
        guardarLimpiezasLocalmente();
        renderizarTablaSheet();
        if (vistaActual === "estadisticas") {
          actualizarEstadisticasYTablaDinamica();
        }
      }
    } else if (eventType === "UPDATE") {
      const idx = listaLimpiezas.findIndex(x => x.id === nuevaFila.id);
      if (idx !== -1) {
        const anterior = listaLimpiezas[idx];
        const nuevoSoporte = nuevaFila.soporte || "";
        const nuevaCat = nuevaFila.categoria || "";
        const nuevoMotivo = nuevaFila.motivo || "";
        const nuevoMonto = nuevaFila.monto || "";
        const nuevaCedula = nuevaFila.cedula || "";
        let nuevoEnProc = "";
        if (nuevaFila.en_proceso !== undefined && nuevaFila.en_proceso !== null && String(nuevaFila.en_proceso).trim() !== "") {
          nuevoEnProc = normalizarNombreEnProceso(nuevaFila.en_proceso);
        } else if (anterior.enProceso) {
          nuevoEnProc = normalizarNombreEnProceso(anterior.enProceso);
        }
        if (nuevoSoporte && String(nuevoSoporte).trim()) {
          nuevoEnProc = "";
        }

        // Si los datos son exactamente idénticos (eco de nuestra propia actualización), no redibujar toda la tabla
        const sinCambios = (anterior.monto || "") === (nuevoMonto || "") &&
                           (anterior.soporte || "") === nuevoSoporte &&
                           (anterior.categoria || "") === nuevaCat &&
                           (anterior.motivo || "") === nuevoMotivo &&
                           (anterior.cedula || "") === nuevaCedula &&
                           normalizarNombreEnProceso(anterior.enProceso || "") === nuevoEnProc;

        if (sinCambios) {
          return;
        }

        // Notificar al usuario si su limpieza fue atendida por alguien más
        if (
          usuarioLogueado &&
          anterior.agente &&
          (anterior.agente.toLowerCase() === usuarioLogueado.usuario.toLowerCase() || anterior.agente.toLowerCase() === usuarioLogueado.nombre.toLowerCase()) &&
          (anterior.soporte !== nuevoSoporte || anterior.categoria !== nuevaCat)
        ) {
          const catLower = (nuevaCat || "").trim().toLowerCase();
          const motLower = (nuevaFila.motivo || "").trim().toLowerCase();
          const esControlAltas = catLower.includes("control de altas");
          const esNoProcede = catLower.includes("no procede") || catLower.includes("rechazo") || motLower.includes("no procede");

          if (esControlAltas) {
            if ((anterior.categoria || "").trim().toLowerCase() !== catLower) {
              reproducirSonidoControlAltas();
            }
            let msg = `Tu limpieza para la cédula <strong>${nuevaFila.cedula}</strong> fue marcada como Control de altas.`;
            if (nuevoSoporte) msg += `<br>👤 Atendido por: <strong>${nuevoSoporte}</strong>`;
            if (nuevaCat) msg += `<br>🏷️ Categoría: <strong>${nuevaCat}</strong>`;
            if (nuevaFila.motivo) msg += `<br>📝 Motivo: <strong>${nuevaFila.motivo}</strong>`;
            notificar("warning", "⚠️ Control de altas", msg, true);
          } else if (esNoProcede) {
            reproducirSonidoNoProcede();
            let msg = `Tu limpieza para la cédula <strong>${nuevaFila.cedula}</strong> no procede.`;
            if (nuevoSoporte) msg += `<br>👤 Atendido por: <strong>${nuevoSoporte}</strong>`;
            if (nuevaCat) msg += `<br>🏷️ Categoría: <strong>${nuevaCat}</strong>`;
            if (nuevaFila.motivo) msg += `<br>📝 Motivo: <strong>${nuevaFila.motivo}</strong>`;
            notificar("error", "🚫 Limpieza No procede 🚫", msg, true);
          } else {
            let msg = `Tu limpieza para la cédula <strong>${nuevaFila.cedula}</strong> ya fue atendida / realizada.`;
            if (nuevoSoporte) msg += `<br>👤 Atendido por: <strong>${nuevoSoporte}</strong>`;
            if (nuevaCat) msg += `<br>🏷️ Categoría: <strong>${nuevaCat}</strong>`;
            if (nuevaFila.motivo) msg += `<br>📝 Motivo: <strong>${nuevaFila.motivo}</strong>`;
            notificar("success", "🔔 ¡Limpieza Realizada!", msg, true);
          }
        }

        listaLimpiezas[idx] = {
          id: nuevaFila.id,
          marcaTemporal: normalizarFechaMarcaTemporal(nuevaFila.marca_temporal),
          monto: nuevaFila.monto,
          agente: nuevaFila.agente,
          cedula: nuevaFila.cedula,
          ceroPagos: !!nuevaFila.cero_pagos,
          soporte: nuevoSoporte,
          categoria: nuevaCat,
          motivo: nuevaFila.motivo || "",
          enProceso: nuevoEnProc
        };
        guardarLimpiezasLocalmente();
        renderizarTablaSheet(false);
        if (vistaActual === "estadisticas") {
          actualizarEstadisticasYTablaDinamica();
        }
      }
    } else if (eventType === "DELETE") {
      listaLimpiezas = listaLimpiezas.filter(x => x.id !== viejaFila.id);
      guardarLimpiezasLocalmente();
      renderizarTablaSheet(false);
      if (vistaActual === "estadisticas") {
        actualizarEstadisticasYTablaDinamica();
      }
    }
  } catch (err) {
    console.error("Error procesando evento Realtime:", err);
  }
}

// ==========================================
// PORTAPAPELES Y TOMA DE CÉDULAS
// ==========================================
function copiarTextoAlPortapapeles(texto) {
  if (!texto) return;
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(texto).catch(() => {
      copiarFallback(texto);
    });
  } else {
    copiarFallback(texto);
  }
}

function copiarFallback(texto) {
  const textArea = document.createElement("textarea");
  textArea.value = texto;
  textArea.style.position = "fixed";
  textArea.style.left = "-999999px";
  textArea.style.top = "-999999px";
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  try {
    document.execCommand("copy");
  } catch (err) {
    console.warn("Fallback copy error:", err);
  }
  document.body.removeChild(textArea);
}

async function toggleTomarCedula(rowId) {
  const item = listaLimpiezas.find(x => x.id === rowId);
  if (!item) return;

  const cedulaTexto = String(item.cedula || "").trim();

  // 1. Copiar cédula inmediatamente al portapapeles para cualquier usuario
  if (cedulaTexto) {
    copiarTextoAlPortapapeles(cedulaTexto);
  }

  // 2. Solo los editores autorizados pueden marcarse en proceso
  if (!esEditor()) {
    notificar("success", "Cédula Copiada", `Cédula <strong>${cedulaTexto}</strong> copiada al portapapeles.`);
    return;
  }

  let miNombre = usuarioLogueado.nombre || usuarioLogueado.usuario;
  miNombre = normalizarNombreEnProceso(miNombre);

  // Si ya tiene un nombre asignado en la columna Soporte, solo se copia y no requiere marcarse
  if (item.soporte && item.soporte.trim()) {
    notificar("info", "Cédula Copiada", `Cédula <strong>${cedulaTexto}</strong> copiada al portapapeles. (Atendida por ${item.soporte}).`);
    return;
  }

  // Si ya estaba en proceso por este usuario, se desmarca
  const enProcActual = normalizarNombreEnProceso(item.enProceso);
  let nuevoEnProceso = "";
  if (enProcActual && enProcActual.toLowerCase() === miNombre.toLowerCase()) {
    item.enProceso = "";
    nuevoEnProceso = "";
    notificar("info", "Cédula Liberada", `Cédula <strong>${cedulaTexto}</strong> copiada y desmarcada.`);
  } else {
    item.enProceso = miNombre;
    nuevoEnProceso = miNombre;
    notificar("success", "Copiada y En Proceso", `Cédula <strong>${cedulaTexto}</strong> copiada y marcada en proceso por <strong>${miNombre}</strong>.`);
  }

  guardarLimpiezasLocalmente();

  // Actualizar el badge en el DOM directamente sin redibujar toda la tabla (0ms de retraso)
  const tr = document.querySelector(`tr[data-row-id="${rowId}"]`);
  if (tr) {
    const celdaClick = tr.querySelector(".cell-cedula-click > div");
    if (celdaClick) {
      const badgeExistente = celdaClick.querySelector(".badge-en-proceso");
      if (badgeExistente) badgeExistente.remove();

      if (nuevoEnProceso && !(item.soporte && item.soporte.trim())) {
        const badge = document.createElement("span");
        badge.className = "badge-en-proceso";
        badge.title = `En proceso por ${nuevoEnProceso} (Toca para desmarcar)`;
        badge.textContent = `⏳ ${nuevoEnProceso}`;
        celdaClick.insertBefore(badge, celdaClick.firstChild);
      }
    }
  } else {
    renderizarTablaSheet(false);
  }

  // Emitir broadcast en tiempo real a todos los compañeros conectados
  if (canalRealtime) {
    try {
      canalRealtime.send({
        type: 'broadcast',
        event: 'en_proceso_sync',
        payload: {
          id: rowId,
          enProceso: item.enProceso
        }
      });
    } catch (e) {
      console.warn("Error broadcast en_proceso:", e);
    }
  }

  if (supabaseClient) {
    (async () => {
      try {
        await supabaseClient
          .from("control_limpiezas")
          .update({ en_proceso: item.enProceso })
          .eq("id", rowId);
      } catch (err) {
        console.warn("Error guardando en_proceso en Supabase:", err);
      }
    })();
  }
}

// ==========================================
// SUBIDA DE LIMPIEZAS Y GENERACIÓN UNIFICADA
// ==========================================

function obtenerTimestampLimpieza(reg) {
  if (!reg) return 0;
  const iso = reg.createdAt || reg.created_at;
  if (iso) {
    const t = Date.parse(iso);
    if (!isNaN(t)) return t;
  }
  const mt = String(reg.marcaTemporal || reg.marca_temporal || "").trim();
  if (mt && mt !== "-") {
    const partes = mt.split(/\s+/);
    const f = (partes[0] || "").split("/");
    if (f.length === 3) {
      const h = (partes[1] || "00:00:00").split(":");
      const d = new Date(
        parseInt(f[2], 10),
        parseInt(f[1], 10) - 1,
        parseInt(f[0], 10),
        parseInt(h[0] || 0, 10),
        parseInt(h[1] || 0, 10),
        parseInt(h[2] || 0, 10)
      );
      if (!isNaN(d.getTime())) return d.getTime();
    }
    const t2 = Date.parse(mt);
    if (!isNaN(t2)) return t2;
  }
  return 0;
}

// Consulta de duplicados directa contra la base de datos completa de Supabase
function esRegistroControlAltas(reg) {
  if (!reg) return false;
  const cat = String(reg.categoria || "").trim().toLowerCase();
  const mot = String(reg.motivo || "").trim().toLowerCase();
  return cat === "control de altas" || cat.includes("control de altas") || mot.includes("control de altas");
}

function construirResultadoCedulaOrdenado(matchesRaw) {
  const ordenados = [...matchesRaw].sort((a, b) => obtenerTimestampLimpieza(b) - obtenerTimestampLimpieza(a));
  const principal = { ...ordenados[0] };
  principal.todosMatches = ordenados;

  // La categoría previa siempre corresponde al registro más reciente que tenga categoría asignada
  const ultimoConCat = ordenados.find(r => String(r.categoria || "").trim() !== "");
  if (ultimoConCat) {
    principal.ultimaCategoria = ultimoConCat.categoria;
    principal.ultimoRegistroConCategoria = ultimoConCat;
    if (!principal.categoria) {
      principal.categoria = ultimoConCat.categoria;
      if (!principal.motivo && ultimoConCat.motivo) principal.motivo = ultimoConCat.motivo;
      if (!principal.soporte && ultimoConCat.soporte) principal.soporte = ultimoConCat.soporte;
    }
  }
  principal.esUltimoControlAltas = Boolean(ultimoConCat && esRegistroControlAltas(ultimoConCat));
  return principal;
}

async function buscarCedulaExistente(cedulaRaw) {
  const cedula = String(cedulaRaw || '').trim();
  if (!cedula) return null;

  // Extraer todos los documentos/cédulas ingresados (separados por coma, barra, saltos de línea, punto y coma)
  const docsIngresados = cedula
    .split(/[,;\/\n\r]+/)
    .map(p => p.trim().replace(/[-\s]/g, '').toLowerCase())
    .filter(Boolean);

  if (docsIngresados.length === 0) {
    const soloLimpio = cedula.replace(/[-\s]/g, '').toLowerCase();
    if (soloLimpio) docsIngresados.push(soloLimpio);
  }

  function coincideRegistro(r) {
    const rCed = String(r.cedula || '').trim().replace(/[-\s]/g, '').toLowerCase();
    const partesReg = String(r.cedula || '')
      .split(/[,;\/\n\r]+/)
      .map(p => p.trim().replace(/[-\s]/g, '').toLowerCase())
      .filter(Boolean);

    return docsIngresados.some(doc => rCed === doc || partesReg.includes(doc));
  }

  // 1. Revisar primero en la memoria local (0ms si ya está cargada)
  const localMatches = listaLimpiezas.filter(coincideRegistro);
  if (localMatches.length > 0) {
    return construirResultadoCedulaOrdenado(localMatches);
  }

  // 2. Si no está en memoria local (ej. días anteriores no cargados en la hoja),
  // consultar directamente en toda la base de datos de Supabase sin importar la fecha
  if (supabaseClient) {
    try {
      const terminos = [];
      docsIngresados.forEach(d => {
        if (d) {
          terminos.push(`cedula.ilike.%${d}%`);
          // Si tiene 9 dígitos costarricense (ej: 112340567), buscar también con formato de guiones (1-1234-0567)
          if (d.length === 9) {
            const conGuiones = `${d[0]}-${d.slice(1, 5)}-${d.slice(5)}`;
            terminos.push(`cedula.ilike.%${conGuiones}%`);
          }
        }
      });

      // Si la cédula original tiene guiones o caracteres específicos y no está ya incluida
      const cOriginalLimpia = cedula.trim();
      if (cOriginalLimpia.length < 50 && !terminos.includes(`cedula.ilike.%${cOriginalLimpia}%`)) {
        terminos.push(`cedula.ilike.%${cOriginalLimpia}%`);
      }

      if (terminos.length > 0) {
        const { data, error } = await supabaseClient
          .from("control_limpiezas")
          .select("id, marca_temporal, monto, agente, cedula, cero_pagos, soporte, categoria, motivo, created_at")
          .or(terminos.slice(0, 15).join(","))
          .order("created_at", { ascending: false })
          .limit(10);

        if (!error && data && data.length > 0) {
          const matchesDB = data.filter(coincideRegistro);
          if (matchesDB.length > 0) {
            const mapeados = matchesDB.map(m => mapearRegistroLimpieza(m));
            // Conservar en memoria para que no tenga que volver a consultar
            mapeados.forEach(m => {
              if (!listaLimpiezas.some(x => x.id === m.id)) {
                listaLimpiezas.push(m);
              }
            });
            guardarLimpiezasLocalmente();
            return construirResultadoCedulaOrdenado(mapeados);
          }
        }
      }
    } catch (e) {
      console.warn("Aviso al consultar cédula en Supabase:", e);
    }
  }

  return null;
}

async function subirLimpiezaDesdePlantilla(opciones = {}) {
  const permitirControlAltas = Boolean(opciones && opciones.permitirControlAltas);
  if (!usuarioLogueado) {
    notificar("warning", "Sesión Requerida", "Debes iniciar sesión para subir una limpieza.");
    document.getElementById("modalLogin").style.display = "flex";
    return false;
  }

  if (document.getElementById("chkNullLS")?.checked) {
    return false;
  }

  if (document.getElementById("chkRecLS")?.checked) {
    return false;
  }

  if (!validarCampos()) {
    notificar("error", "Campos Incompletos", "Por favor completa los campos obligatorios antes de subir.");
    return false;
  }

  const cedula = document.getElementById("cedula").value.trim();
  const esReversion = document.getElementById("chkReversionLS")?.checked || false;

  // Validación de duplicados: No permitir subir la misma cédula consultando la base de datos (excepto si es una Reversión)
  const cedulaExistente = (!esReversion && !permitirControlAltas) ? await buscarCedulaExistente(cedula) : null;

  if (cedulaExistente) {
    let detalle = `La cédula <strong>${cedula}</strong> ya se encuentra registrada en la hoja de control.`;
    if (cedulaExistente.marcaTemporal) detalle += `<br>⏱️ Fecha: <strong>${cedulaExistente.marcaTemporal}</strong>`;
    if (cedulaExistente.agente) detalle += `<br>👤 Solicitado por: <strong>${cedulaExistente.agente}</strong>`;
    if (cedulaExistente.soporte) detalle += `<br>🎧 Atendido por: <strong>${cedulaExistente.soporte}</strong>`;
    if (cedulaExistente.categoria) detalle += `<br>🏷️ Categoría: <strong>${cedulaExistente.categoria}</strong>`;

    const catExLower = String(cedulaExistente.categoria || "").toLowerCase();
    const esPreviaNoProcede = catExLower.includes("no procede") || catExLower.includes("rechazo");
    if (esPreviaNoProcede) {
      let detalleNP = `La cédula <strong>${cedula}</strong> no procede.`;
      if (cedulaExistente.marcaTemporal) detalleNP += `<br>⏱️ Fecha: <strong>${cedulaExistente.marcaTemporal}</strong>`;
      if (cedulaExistente.agente) detalleNP += `<br>👤 Solicitado por: <strong>${cedulaExistente.agente}</strong>`;
      if (cedulaExistente.soporte) detalleNP += `<br>🎧 Atendido por: <strong>${cedulaExistente.soporte}</strong>`;
      if (cedulaExistente.categoria) detalleNP += `<br>🏷️ Categoría: <strong>${cedulaExistente.categoria}</strong>`;
      if (cedulaExistente.motivo) detalleNP += `<br>📝 Motivo: <strong>${cedulaExistente.motivo}</strong>`;
      notificar("error", "🚫 Limpieza No procede 🚫", detalleNP, 9500);
    } else {
      notificar("warning", "⚠️ Cédula Ya Subida", detalle, 9500);
    }
    return false;
  }

  // Montos
  const montoFP = document.getElementById('montoFacturasPendientesLS')?.value.trim() || "";
  const montoWO = document.getElementById('montoWritteOffLS')?.value.trim() || "";
  const montoCP = document.getElementById('montoCeroPagosLS')?.value.trim() || "";
  
  let terminosMonto = [];
  if (montoFP) terminosMonto.push(montoFP);
  if (montoCP) terminosMonto.push(montoCP);
  if (montoWO) terminosMonto.push(montoWO);
  const montoTexto = terminosMonto.length > 0 ? terminosMonto.join("+") : (document.getElementById("monto")?.value.trim() || "0.00");
  const esIncubadora = document.getElementById("chkIncubadoraLS")?.checked || false;
  const tieneCeroPagos = !!montoCP || esIncubadora;

  const agenteActual = usuarioLogueado.usuario || usuarioLogueado.nombre;

  const ahora = new Date();
  const nuevoId = "id_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
  const marcaNueva = formatearFechaHoraEstandar(ahora);

  const nuevo = {
    id: nuevoId,
    marcaTemporal: marcaNueva,
    monto: montoTexto,
    agente: agenteActual,
    cedula: cedula,
    ceroPagos: tieneCeroPagos,
    soporte: "",
    categoria: esReversion ? "Reversión" : "",
    motivo: "",
    enProceso: ""
  };

  listaLimpiezas.unshift(nuevo);
  guardarLimpiezasLocalmente();
  renderizarTablaSheet();
  if (vistaActual === "estadisticas") {
    actualizarEstadisticasYTablaDinamica();
  }

  if (supabaseClient) {
    const insertObj = {
      id: nuevoId,
      marca_temporal: marcaNueva,
      monto: montoTexto,
      agente: agenteActual,
      cedula: cedula,
      cero_pagos: tieneCeroPagos,
      soporte: "",
      categoria: esReversion ? "Reversión" : "",
      motivo: ""
    };
    try {
      const { error } = await supabaseClient.from("control_limpiezas").insert({ ...insertObj, en_proceso: "" });
      if (error) {
        console.warn("Reintentando insert sin en_proceso:", error.message);
        await supabaseClient.from("control_limpiezas").insert(insertObj);
      }
    } catch (err) {
      console.warn("Error subiendo limpieza a Supabase:", err);
    }
  }

  notificar("success", "Limpieza Subida", `Cédula <strong>${cedula}</strong> registrada en la hoja de control.`);
  return true;
}

function extraerDatosParaHistorial(seleccion, esRec, esReversion, esNull) {
  const gestionVal = document.getElementById("gestion")?.value.trim() || "";
  const dtsVal = document.getElementById("dts")?.value.trim() || "";
  const nombreVal = document.getElementById("nombre")?.value.trim() || "";
  const cedulaRegular = document.getElementById("cedula")?.value.trim() || "";
  const cedulaRechazo = document.getElementById("cedulaRechazo")?.value.trim() || "";
  let docVal = cedulaRegular || cedulaRechazo;

  if (typeof esNull === "undefined") {
    esNull = document.getElementById("chkNullLS")?.checked || false;
  }

  let montoVal = "";
  let condicionesVal = "";
  let plantillaNombre = seleccion;

  if (seleccion === "LIMPIEZA DE SALDOS") {
    const mWO = document.getElementById('montoWritteOffLS')?.value.trim() || "";
    const mFP = document.getElementById('montoFacturasPendientesLS')?.value.trim() || "";
    const mCP = document.getElementById('montoCeroPagosLS')?.value.trim() || "";
    const esIncubadora = document.getElementById("chkIncubadoraLS")?.checked || false;
    let terminos = [];
    if (mFP) terminos.push(`FP: ₡${formatMonto(mFP)}`);
    if (mCP) terminos.push(`${esIncubadora ? "CP Incubadora" : "CP"}: ₡${formatMonto(mCP)}`);
    if (mWO) terminos.push(`WO: ₡${formatMonto(mWO)}`);
    const totalLimpieza = formatMonto([mFP, mCP, mWO].filter(Boolean).join("+"));
    montoVal = terminos.length ? `₡${totalLimpieza} (${terminos.join(", ")})` : "-";

    if (esNull) {
      plantillaNombre = "LIMPIEZA";
      condicionesVal = "NULL (No se puede realizar limpieza)";
    } else if (esRec) {
      plantillaNombre = "LIMPIEZA REC";
      condicionesVal = esIncubadora ? "Condonación REC (Cero Pagos Incubadora)" : "Condonación REC";
    } else if (esReversion) {
      plantillaNombre = "LIMPIEZA";
      condicionesVal = esIncubadora ? "Reversión (Cero Pagos Incubadora)" : "Reversión";
    } else if (esIncubadora) {
      plantillaNombre = "LIMPIEZA";
      condicionesVal = "Cero Pagos Incubadora";
    } else {
      plantillaNombre = "LIMPIEZA";
      condicionesVal = "Condonación";
    }
  } else if (seleccion === "NO PROCEDE") {
    const dNP = obtenerNoProcedeDatos();
    const conMonto = dNP.montos.filter(m => m.monto);
    if (conMonto.length) {
      const total = formatMonto(conMonto.map(m => m.monto).join("+"));
      const desglose = conMonto.map(m => `${m.etiqueta}: ₡${formatMonto(m.monto)}`).join(", ");
      montoVal = `₡${total} (${desglose})`;
    }
    const partesCond = dNP.condiciones.map(c => c.frase || c.etiqueta);
    if (dNP.cartaDescargoConDispositivo) {
      partesCond.push("Carta de Descargo (Con dispositivo)");
      if (dNP.terminal) partesCond.push(`Terminal: ${dNP.terminal}`);
    } else if (dNP.cartaDescargoSinDispositivo) {
      partesCond.push("Carta de Descargo (Sin dispositivo)");
    }
    condicionesVal = partesCond.join(", ");
  } else if (seleccion === "NC APLICADA") {
    const m = document.getElementById("monto")?.value.trim() || "";
    if (m) montoVal = `₡${formatMonto(m)}`;
    const f = document.getElementById("fecha")?.value.trim() || "";
    if (f) condicionesVal = `Fecha NC: ${f}`;
  } else {
    if (seleccion.includes("NO COINCIDE")) {
      plantillaNombre = "NO COINCIDE";
      condicionesVal = "No coincide";
      if (!docVal) docVal = "SIN DOCUMENTO";
    } else if (seleccion.indexOf("SIN INFORMAC") !== -1) {
      plantillaNombre = "SIN INFORMACION";
      condicionesVal = "Sin informacion";
      if (!docVal) docVal = "SIN DOCUMENTO";
    } else {
      condicionesVal = seleccion;
    }
  }
  const res = {
    gestion: gestionVal,
    dts: dtsVal,
    cedula: docVal,
    nombre: nombreVal,
    plantilla: plantillaNombre,
    monto: montoVal || "-",
    condiciones: condicionesVal || "-",
    rawFP: (seleccion === "LIMPIEZA DE SALDOS") ? (document.getElementById('montoFacturasPendientesLS')?.value.trim() || "") : "",
    rawCP: (seleccion === "LIMPIEZA DE SALDOS") ? (document.getElementById('montoCeroPagosLS')?.value.trim() || "") : "",
    rawWO: (seleccion === "LIMPIEZA DE SALDOS") ? (document.getElementById('montoWritteOffLS')?.value.trim() || "") : "",
    rawRec: Boolean(esRec),
    rawReversion: Boolean(esReversion),
    rawNull: Boolean(esNull),
    rawIncubadora: document.getElementById("chkIncubadoraLS")?.checked || false
  };

  try {
    const ag = (typeof usuarioLogueado !== "undefined" && usuarioLogueado) 
      ? (usuarioLogueado.usuario || usuarioLogueado.nombre || "") 
      : "";
    if (ag) {
      localStorage.setItem("ultimaGestionAgente_" + ag, JSON.stringify(res));
    }
  } catch (e) {}

  return res;
}

async function generarYProcesarPlantilla() {
  const select = document.getElementById("plantilla");
  const seleccion = select.value;

  if (seleccion === "LIMPIEZA DE SALDOS") {
    const totalSaldos = (typeof calcularTotalLimpiezaSaldos === "function") ? calcularTotalLimpiezaSaldos() : 0;
    if (totalSaldos > 63000) {
      if (typeof notificar === "function") {
        notificar("error", "Monto Excedido", `Monto excedido validar monto. El total es ₡${totalSaldos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, el máximo permitido es ₡63,000.00.`);
      }
      if (typeof mostrarModalAlerta === "function") {
        await mostrarModalAlerta({
          tipo: "danger",
          icono: "&#9888;&#65039;",
          titulo: "Monto excedido validar monto",
          subtitulo: "Límite máximo permitido: ₡63,000.00",
          mensaje: `El monto total de la condonación (<strong>₡${totalSaldos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>) supera el límite máximo permitido de <strong>₡63,000.00</strong>.`,
          textoConfirmar: "Aceptar"
        });
      } else {
        alert(`Monto excedido validar monto.\n\nEl monto total de la condonación (₡${totalSaldos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) supera el límite máximo permitido de ₡63,000.00.`);
      }
      return;
    }
    if (totalSaldos < 2750) {
      if (typeof notificar === "function") {
        notificar("error", "Monto Fuera de Rango", `Monto fuera de rango validar monto. El total es ₡${totalSaldos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, el mínimo permitido es ₡2,750.00.`);
      }
      if (typeof mostrarModalAlerta === "function") {
        await mostrarModalAlerta({
          tipo: "warning",
          icono: "&#9888;&#65039;",
          titulo: "Monto fuera de rango validar monto",
          subtitulo: "Límite mínimo requerido: ₡2,750.00",
          mensaje: `El monto total de la condonación (<strong>₡${totalSaldos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>) es inferior al mínimo permitido de ₡2,750.00.`,
          textoConfirmar: "Aceptar"
        });
      } else {
        alert(`Monto fuera de rango validar monto.\n\nEl monto total de la condonación (₡${totalSaldos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) es inferior al mínimo permitido de ₡2,750.00.`);
      }
      return;
    }
  }

  const montoFP = document.getElementById('montoFacturasPendientesLS')?.value.trim() || "";
  const montoCP = document.getElementById('montoCeroPagosLS')?.value.trim() || "";
  const esReversion = document.getElementById("chkReversionLS")?.checked || false;
  const esRec = document.getElementById("chkRecLS")?.checked || false;
  const esNull = document.getElementById("chkNullLS")?.checked || false;
  const esIncubadora = document.getElementById("chkIncubadoraLS")?.checked || false;
  const cedula = document.getElementById("cedula")?.value.trim() || "";

  const tieneSaldoFPoCP = (seleccion === "LIMPIEZA DE SALDOS") && !esRec && !esNull && (montoFP !== "" || montoCP !== "" || esIncubadora);

  if (tieneSaldoFPoCP) {
    const cedulaExistente = !esReversion ? await buscarCedulaExistente(cedula) : null;

    if (cedulaExistente) {
      // Solo mostrar alerta de Control de Altas si la última categoría asignada (la más reciente) es Control de altas
      const todosLosMatches = Array.isArray(cedulaExistente.todosMatches) && cedulaExistente.todosMatches.length > 0
        ? cedulaExistente.todosMatches
        : [cedulaExistente];

      const ultimoRegConCat = cedulaExistente.ultimoRegistroConCategoria || cedulaExistente;
      const esUltimoControlAltas = Boolean(
        cedulaExistente.esUltimoControlAltas !== undefined
          ? cedulaExistente.esUltimoControlAltas
          : esRegistroControlAltas(ultimoRegConCat)
      );
      const matchCA = esUltimoControlAltas ? ultimoRegConCat : null;

      if (matchCA) {
        // Extraer todos los documentos encontrados en los registros coincidentes
        const docsEncontrados = [];
        todosLosMatches.forEach(m => {
          if (m.cedula) {
            const partes = String(m.cedula).split(/[,;\/\n\r]+/).map(p => p.trim()).filter(Boolean);
            partes.forEach(p => {
              if (!docsEncontrados.includes(p)) docsEncontrados.push(p);
            });
          }
        });
        const docsTexto = docsEncontrados.length > 0 ? docsEncontrados.join(', ') : (matchCA.cedula || cedula);

        let detalleControlAltasHtml = `
          <div style="text-align: left; margin-bottom: 8px; font-size: 0.9rem; line-height: 1.5;">
            <div style="background: rgba(255, 255, 255, 0.05); padding: 10px 14px; border-radius: 8px; border: 1px solid var(--card-border); margin-bottom: 12px;">
              📄 <strong>Documento(s) en la hoja:</strong> <span style="color: var(--accent); font-weight: 700; word-break: break-all;">${typeof escapeHTML === 'function' ? escapeHTML(docsTexto) : docsTexto}</span><br>
              🔍 <strong>Documento ingresado:</strong> <strong>${typeof escapeHTML === 'function' ? escapeHTML(cedula) : cedula}</strong><br>
              🏷️ <strong>Categoría previa:</strong> <span class="pill-cat-controlaltas" style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 0.78rem; font-weight: 600; margin-left: 4px;">Control de altas</span>
              ${matchCA.marcaTemporal ? `<br>⏱️ <strong>Fecha:</strong> ${matchCA.marcaTemporal}` : ''}
              ${matchCA.agente ? `<br>👤 <strong>Solicitado por:</strong> ${matchCA.agente}` : ''}
              ${matchCA.soporte ? `<br>🎧 <strong>Atendido por:</strong> ${matchCA.soporte}` : ''}
            </div>
            <div style="background: rgba(0, 188, 212, 0.12); border-left: 4px solid var(--accent); padding: 12px 14px; border-radius: 6px; font-weight: 600; font-size: 0.95rem; color: var(--text-primary); text-align: center;">
              Documento con control de altas, ¿ya se corrigió la información del cliente en el sistema?
            </div>
          </div>
        `;

        let detalleControlAltasTexto = `Documento(s) en la hoja: ${docsTexto}\nDocumento ingresado: ${cedula}\nCategoría: Control de altas\n\nDocumento con control de altas, ¿ya se corrigió la información del cliente en el sistema?`;

        const yaSeCorrigio = (typeof mostrarModalConfirmacion === "function")
          ? await mostrarModalConfirmacion({
              tipo: "warning",
              icono: "&#128203;",
              titulo: "Documento con Control de Altas",
              subtitulo: "Validación de información del cliente",
              mensaje: detalleControlAltasHtml,
              textoConfirmar: "Sí",
              textoCancelar: "No"
            })
          : confirm(detalleControlAltasTexto);

        if (yaSeCorrigio) {
          // Capturar datos ANTES de que copiarTexto() limpie los campos
          const datosHist = extraerDatosParaHistorial(seleccion, esRec, esReversion, esNull);

          const subido = await subirLimpiezaDesdePlantilla({ permitirControlAltas: true });
          if (subido) {
            if (generarPlantilla()) {
              if (typeof guardarEnHistorialPlantillas === "function") {
                guardarEnHistorialPlantillas(datosHist);
              }
              copiarTexto();
            }
          }
          return;
        } else {
          // Si seleccionan que No: no permite subir a limpieza
          if (typeof notificar === "function") {
            notificar("warning", "Subida No Permitida", `No se permite subir a la hoja de limpiezas el documento <strong>${typeof escapeHTML === 'function' ? escapeHTML(cedula) : cedula}</strong> porque la información del cliente no ha sido corregida en el sistema.`);
          }
          return;
        }
      }
      const catMostrada = cedulaExistente.ultimaCategoria || cedulaExistente.categoria || "";
      const catMostradaLower = String(catMostrada).trim().toLowerCase();
      const esPreviaNoProcede = catMostradaLower.includes("no procede") || catMostradaLower.includes("rechazo");
      const claseCat = (typeof obtenerClaseCategoria === "function") ? obtenerClaseCategoria(catMostrada) : "";
      const estiloCat = (typeof obtenerEstiloInlineCategoria === "function") ? obtenerEstiloInlineCategoria(catMostrada) : "";

      let detalleAviso = `⚠️ La cédula ${cedula} ya se encuentra registrada en la hoja de control.`;
      if (cedulaExistente.marcaTemporal) detalleAviso += `\n⏱️ Fecha: ${cedulaExistente.marcaTemporal}`;
      if (cedulaExistente.agente) detalleAviso += `\n👤 Solicitada por: ${cedulaExistente.agente}`;
      if (cedulaExistente.soporte) detalleAviso += `\n🎧 Atendida por: ${cedulaExistente.soporte}`;
      if (catMostrada) detalleAviso += `\n🏷️ Categoría previa: ${catMostrada}`;
      if (cedulaExistente.motivo) detalleAviso += `\n📝 Motivo: ${cedulaExistente.motivo}`;
      detalleAviso += `\n\n¿Deseas generar la plantilla pero SIN subirla a la hoja de limpiezas?`;

      let detalleHtml = `La cédula <strong>${typeof escapeHTML === 'function' ? escapeHTML(cedula) : cedula}</strong> ya se encuentra registrada en la hoja de control.<br>`;
      if (cedulaExistente.marcaTemporal) detalleHtml += `<br>⏱️ <strong>Fecha:</strong> ${cedulaExistente.marcaTemporal}`;
      if (cedulaExistente.agente) detalleHtml += `<br>👤 <strong>Solicitada por:</strong> ${cedulaExistente.agente}`;
      if (cedulaExistente.soporte) detalleHtml += `<br>🎧 <strong>Atendida por:</strong> ${cedulaExistente.soporte}`;
      if (catMostrada) detalleHtml += `<br>🏷️ <strong>Categoría previa:</strong> <span class="sheet-pill-btn ${claseCat}" style="display: inline-flex; min-width: auto; padding: 2px 10px; font-size: 0.78rem; margin-left: 4px; cursor: default; ${estiloCat}">${typeof escapeHTML === 'function' ? escapeHTML(catMostrada) : catMostrada}</span>`;
      if (cedulaExistente.motivo) detalleHtml += `<br>📝 <strong>Motivo:</strong> ${typeof escapeHTML === 'function' ? escapeHTML(cedulaExistente.motivo) : cedulaExistente.motivo}`;
      detalleHtml += `<br><br>¿Deseas generar la plantilla pero <strong>SIN subirla</strong> a la hoja de limpiezas?`;

      const deseaGenerar = (typeof mostrarModalConfirmacion === "function")
        ? await mostrarModalConfirmacion({
            tipo: esPreviaNoProcede ? "danger" : "warning",
            icono: esPreviaNoProcede ? "🚫" : "&#9888;&#65039;",
            titulo: esPreviaNoProcede ? "Cédula registrada (No procede)" : "Cédula ya registrada",
            subtitulo: "Último resultado registrado en la hoja",
            mensaje: detalleHtml,
            textoConfirmar: "Generar plantilla",
            textoCancelar: "Cancelar"
          })
        : confirm(detalleAviso);

      if (!deseaGenerar) {
        return;
      }

      // Capturar datos ANTES de que copiarTexto() limpie los campos
      const datosHist = extraerDatosParaHistorial(seleccion, esRec, esReversion, esNull);
      if (!datosHist.condiciones || datosHist.condiciones === "-") {
        datosHist.condiciones = "Condonación";
      }

      if (generarPlantilla()) {
        if (typeof guardarEnHistorialPlantillas === "function") {
          guardarEnHistorialPlantillas(datosHist);
        }
        copiarTexto();
        notificar("warning", "Plantilla Generada (Sin Subir)", `Plantilla copiada al portapapeles y registrada en el Historial. La cédula <strong>${cedula}</strong> ya estaba en la hoja de cálculo.`);
      }
      return;
    }

    // Capturar datos ANTES de que copiarTexto() limpie los campos
    const datosHist = extraerDatosParaHistorial(seleccion, esRec, esReversion, esNull);

    const subido = await subirLimpiezaDesdePlantilla();
    if (subido) {
      if (generarPlantilla()) {
        if (typeof guardarEnHistorialPlantillas === "function") {
          guardarEnHistorialPlantillas(datosHist);
        }
        copiarTexto();
      }
    }
  } else {
    // Capturar datos ANTES de que copiarTexto() limpie los campos
    const datosHist = extraerDatosParaHistorial(seleccion, esRec, esReversion, esNull);

    if (generarPlantilla()) {
      if (typeof guardarEnHistorialPlantillas === "function") {
        guardarEnHistorialPlantillas(datosHist);
      }
      copiarTexto();
      if (esNull) {
        notificar("info", "NULL - Plantilla Generada", `Plantilla copiada al portapapeles y registrada en el Historial. No se subiÃ³ a la hoja de limpiezas por ser NULL (No se puede realizar limpieza).`);
      } else if (esRec) {
        notificar("info", "REC - Plantilla Generada", `Plantilla copiada al portapapeles y registrada en el Historial. No se subió a la hoja de limpiezas por ser REC.`);
      }
    }
  }
}

// ==========================================
// COMPONENTE DROPDOWN PERSONALIZADO REDONDEADO
// ==========================================
let _dropdownActivoInfo = null;

function renderizarPillBoton(rowId, campo, valor, puedeEditar) {
  let clasePill = "";
  let minWidth = "120px";
  let estiloExtra = "";
  if (campo === "soporte") {
    clasePill = obtenerClaseSoporte(valor);
    minWidth = "125px";
    if (valor && typeof obtenerEstiloInlineSoporte === "function") {
      estiloExtra = obtenerEstiloInlineSoporte(valor);
    }
  } else if (campo === "categoria") {
    clasePill = obtenerClaseCategoria(valor);
    minWidth = "155px";
    if (valor && typeof obtenerEstiloInlineCategoria === "function") {
      estiloExtra = obtenerEstiloInlineCategoria(valor);
    }
  } else if (campo === "motivo") {
    clasePill = obtenerClaseMotivo(valor);
    minWidth = "195px";
  }

  const disabledAttr = !puedeEditar ? 'disabled title="Solo editores autorizados"' : '';
  const onclickHandler = puedeEditar ? `onclick="event.stopPropagation(); toggleCustomDropdown(this, '${rowId}', '${campo}')"` : '';

  return `
    <button 
      type="button" 
      class="sheet-pill-btn ${clasePill}" 
      data-row-id="${rowId}" 
      data-campo="${campo}" 
      data-valor="${valor || ''}" 
      style="min-width: ${minWidth}; ${estiloExtra}"
      ${disabledAttr}
      ${onclickHandler}
    >
      <span class="sheet-pill-label">${valor || ''}</span>
      ${puedeEditar ? '<span class="sheet-pill-arrow">▾</span>' : ''}
    </button>
  `;
}

function toggleCustomDropdown(btnElem, rowId, campo) {
  const menu = document.getElementById("sheetDropdownMenu");
  if (!menu) return;

  if (_dropdownActivoInfo && _dropdownActivoInfo.btnElem === btnElem && menu.style.display === "block") {
    cerrarCustomDropdown();
    return;
  }

  _dropdownActivoInfo = { btnElem, rowId, campo };

  let opciones = [];
  if (campo === "soporte") {
    opciones = OPCIONES_SOPORTE;
  } else if (campo === "categoria") {
    opciones = OPCIONES_CATEGORIA;
  } else if (campo === "motivo") {
    opciones = OPCIONES_MOTIVO;
  }

  const valorActual = btnElem.getAttribute("data-valor") || "";

  let html = `<div class="sheet-dropdown-inner">`;
  opciones.forEach(op => {
    const esVacio = !op.valor;
    const texto = esVacio ? "— Quitar selección —" : op.texto;
    const esSeleccionado = (op.valor === valorActual);
    const claseOpt = esVacio ? "pill-opt-empty" : op.clase;

    let estiloOptExtra = "";
    if (campo === "soporte" && op.valor && typeof obtenerEstiloInlineSoporte === "function") {
      const inlineSop = obtenerEstiloInlineSoporte(op.valor);
      if (inlineSop) estiloOptExtra = `style="${inlineSop}"`;
    } else if (campo === "categoria" && op.valor && typeof obtenerEstiloInlineCategoria === "function") {
      const inlineCat = obtenerEstiloInlineCategoria(op.valor);
      if (inlineCat) estiloOptExtra = `style="${inlineCat}"`;
    }

    html += `
      <div 
        class="sheet-dropdown-item ${claseOpt} ${esSeleccionado ? 'active-opt' : ''}" 
        ${estiloOptExtra}
        onclick="seleccionarOpcionDropdown('${rowId}', '${campo}', '${op.valor.replace(/'/g, "\\'")}')"
      >
        <span>${texto}</span>
        ${esSeleccionado ? '<span class="opt-check">✓</span>' : ''}
      </div>
    `;
  });
  html += `</div>`;

  menu.innerHTML = html;
  menu.style.display = "block";

  posicionarCustomDropdown(btnElem, menu);
}

function posicionarCustomDropdown(btnElem, menu) {
  const rect = btnElem.getBoundingClientRect();
  const menuWidth = Math.max(rect.width, 175);
  menu.style.minWidth = `${menuWidth}px`;

  const margin = 6;
  let top = rect.bottom + margin;
  let left = rect.left + (rect.width / 2) - (menuWidth / 2);

  if (left < 10) left = 10;
  if (left + menuWidth > window.innerWidth - 10) {
    left = window.innerWidth - menuWidth - 10;
  }

  const menuHeight = menu.offsetHeight || 240;
  if (top + menuHeight > window.innerHeight - 10 && rect.top - menuHeight - margin > 10) {
    top = rect.top - menuHeight - margin;
  }

  menu.style.top = `${top + window.scrollY}px`;
  menu.style.left = `${left + window.scrollX}px`;
}

function seleccionarOpcionDropdown(rowId, campo, valor) {
  if (_dropdownActivoInfo && _dropdownActivoInfo.btnElem) {
    const btn = _dropdownActivoInfo.btnElem;
    actualizarColumna(rowId, campo, valor, btn);
  } else {
    actualizarColumna(rowId, campo, valor);
  }
  cerrarCustomDropdown();
}

function cerrarCustomDropdown() {
  const menu = document.getElementById("sheetDropdownMenu");
  if (menu) menu.style.display = "none";
  _dropdownActivoInfo = null;
}

document.addEventListener("click", (e) => {
  const menu = document.getElementById("sheetDropdownMenu");
  if (menu && menu.style.display === "block") {
    if (!menu.contains(e.target) && (!_dropdownActivoInfo || !_dropdownActivoInfo.btnElem.contains(e.target))) {
      cerrarCustomDropdown();
    }
  }
});

window.addEventListener("resize", cerrarCustomDropdown);
document.addEventListener("scroll", (e) => {
  const menu = document.getElementById("sheetDropdownMenu");
  if (!menu || menu.style.display !== "block") return;
  // Si el scroll ocurre dentro del propio menú flotante, permitir el scroll sin cerrarlo
  if (e.target === menu || menu.contains(e.target)) {
    return;
  }
  // Si el scroll fue en la página o en la tabla, cerramos el menú
  cerrarCustomDropdown();
}, true);

// ==========================================
// RENDERIZADO DE FILA INDIVIDUAL Y TABLA
// ==========================================
function crearElementoFilaSheet(row, puedeEditar) {
  const tr = document.createElement("tr");
  tr.setAttribute("data-row-id", row.id);

  // 1. Cédula y botón de edición para editores
  const textoCedulaRaw = String(row.cedula || '-').trim();
  const cedulaEscapada = textoCedulaRaw.replace(/"/g, '&quot;');

  let celdaCedula = `
    <div class="cedula-wrapper">
      <strong class="cedula-num-text" title="Cédula / Documentos: ${cedulaEscapada}&#10;📋 Toca para copiar al portapapeles">${textoCedulaRaw}</strong>
      ${puedeEditar ? `<button type="button" class="btn-edit-cedula" onclick="event.stopPropagation(); editarCedulaDirecta('${row.id}')" title="Modificar número de cédula (Editor)" style="background: transparent; border: none; cursor: pointer; font-size: 0.82rem; padding: 0 2px; color: #90caf9; opacity: 0.75; transition: opacity 0.2s; flex-shrink: 0;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.75'">✏️</button>` : ''}
    </div>
  `;

  // 2. Monto editable para editores
  let celdaMonto = "";
  if (puedeEditar) {
    celdaMonto = `
      <input 
        type="text" 
        class="sheet-monto-input" 
        value="${row.monto || ''}" 
        placeholder="0.00"
        title="Haz clic para modificar el monto (Presiona Enter o desenfoca para guardar)"
        onblur="actualizarMontoFila('${row.id}', this.value, this)" 
        onkeydown="if(event.key==='Enter') this.blur()"
        style="width: 100px; padding: 3px 6px; margin: 0 auto; font-weight: bold; font-size: 0.84rem; background: var(--input-bg); border: 1px solid var(--card-border); border-radius: 6px; color: var(--input-text); text-align: center;"
      >
    `;
  } else {
    celdaMonto = `<strong>${row.monto || '-'}</strong>`;
  }

  // 3. Dropdown personalizado Soporte
  let selectSoporte = renderizarPillBoton(row.id, 'soporte', row.soporte, puedeEditar);

  // 4. Dropdown personalizado Categoría (Columna 7)
  let selectCategoria = renderizarPillBoton(row.id, 'categoria', row.categoria, puedeEditar);

  // 5. Dropdown personalizado Motivo (Columna 8)
  let selectMotivo = renderizarPillBoton(row.id, 'motivo', row.motivo, puedeEditar);

  // Badge "En proceso": Solo se muestra si alguien la tomó y la columna Soporte aún NO tiene nombre
  const enProc = normalizarNombreEnProceso(row.enProceso || "");
  const tieneSoporte = !!(row.soporte || "").trim();
  const mostrarBadgeEnProceso = enProc && !tieneSoporte;

  const badgeHTML = mostrarBadgeEnProceso
    ? `<span class="badge-en-proceso" title="En proceso por ${enProc} (Toca para desmarcar)">⏳ ${enProc}</span>`
    : ``;

  tr.innerHTML = `
    <td style="text-align: center;">${normalizarFechaMarcaTemporal(row.marcaTemporal)}</td>
    <td style="text-align: center;">${celdaMonto}</td>
    <td style="text-align: center;">${row.agente || '-'}</td>
    <td class="cell-cedula-click" onclick="toggleTomarCedula('${row.id}')" style="text-align: center;" title="Cédula / Documentos: ${cedulaEscapada}&#10;📋 Toca para copiar al portapapeles${puedeEditar ? ' (o marcar en proceso)' : ''}">
      <div class="cell-cedula-inner" style="display: inline-flex; align-items: center; justify-content: center; gap: 6px; max-width: 100%; overflow: hidden;">
        ${badgeHTML}
        ${celdaCedula}
      </div>
    </td>
    <td style="text-align: center; font-weight: bold; font-size: 1.15rem; color: #4caf50;">${row.ceroPagos ? '✓' : ''}</td>
    <td style="text-align: center;">${selectSoporte}</td>
    <td style="text-align: center;">${selectCategoria}</td>
    <td style="text-align: center;">${selectMotivo}</td>
    <td style="text-align: center;">
      ${puedeEditar ? `<button style="background: #d32f2f; color: #fff; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 0.75rem;" onclick="eliminarRegistro('${row.id}')" title="Eliminar fila">🗑️</button>` : `<span style="color:#999;" title="Solo lectura">🔒</span>`}
    </td>
  `;

  return tr;
}

function renderizarSiguienteLoteDOM() {
  const tbody = document.getElementById("tablaSheetBody");
  if (!tbody) return;

  const inicio = filasRenderizadasDOM;
  const siguienteLote = _listaFiltradaActual.slice(inicio, inicio + FILAS_POR_LOTE_DOM);
  if (siguienteLote.length === 0) {
    actualizarMensajeEstadoFooter();
    return;
  }

  const puedeEditar = esEditor();
  const fragment = document.createDocumentFragment();

  siguienteLote.forEach(row => {
    const tr = crearElementoFilaSheet(row, puedeEditar);
    fragment.appendChild(tr);
  });

  tbody.appendChild(fragment);
  filasRenderizadasDOM += siguienteLote.length;
  actualizarMensajeEstadoFooter();
}

function renderizarTablaSheet(resetearPaginacion = true) {
  const tbody = document.getElementById("tablaSheetBody");
  if (!tbody) return;

  const filtro = (document.getElementById("filtroSheet")?.value || "").toLowerCase().trim();
  _filtroSheetActual = filtro;

  const filtrados = listaLimpiezas.filter(row => {
    if (!filtro) return true;
    return (row.cedula || "").toLowerCase().includes(filtro) ||
           (row.agente || "").toLowerCase().includes(filtro) ||
           (row.soporte || "").toLowerCase().includes(filtro) ||
           (row.categoria || "").toLowerCase().includes(filtro) ||
           (row.motivo || "").toLowerCase().includes(filtro) ||
           (row.monto || "").toLowerCase().includes(filtro);
  });
  _listaFiltradaActual = filtrados;

  if (filtrados.length === 0) {
    if (filtro) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 24px; color: #90caf9;">
        No hay coincidencias en los registros cargados actualmente.<br>
        <button type="button" class="btn-header-action" onclick="buscarEnSupabaseDirecto()" style="margin-top: 10px; background: var(--accent); color: var(--accent-oncolor);">
          🔍 Buscar "${filtro}" en todo el historial de Supabase
        </button>
      </td></tr>`;
    } else {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 22px; color: #aaa; font-style: italic;">No hay registros en la hoja de control.</td></tr>`;
    }
    actualizarEstadoScrollLoader(false, "");
    return;
  }

  if (resetearPaginacion) {
    filasRenderizadasDOM = FILAS_POR_LOTE_DOM;
  } else {
    filasRenderizadasDOM = Math.max(filasRenderizadasDOM, FILAS_POR_LOTE_DOM);
  }

  tbody.innerHTML = "";
  const puedeEditar = esEditor();
  const primerLote = filtrados.slice(0, filasRenderizadasDOM);
  const fragment = document.createDocumentFragment();

  primerLote.forEach(row => {
    const tr = crearElementoFilaSheet(row, puedeEditar);
    fragment.appendChild(tr);
  });

  tbody.appendChild(fragment);
  actualizarMensajeEstadoFooter();
}

let debounceTimerFiltro = null;
let buscandoEnSupabase = false;

function manejarFiltroSheet(termino) {
  renderizarTablaSheet();

  clearTimeout(debounceTimerFiltro);
  const termLimpio = (termino || "").trim();

  // Si tiene al menos 3 dígitos/letras y no hay coincidencia local
  if (termLimpio.length >= 3 && supabaseClient) {
    debounceTimerFiltro = setTimeout(() => {
      buscarEnSupabaseDirecto(termLimpio);
    }, 550);
  }
}

async function buscarEnSupabaseDirecto(terminoForzado) {
  const input = document.getElementById("filtroSheet");
  const termino = (terminoForzado || (input ? input.value : "")).trim();
  if (!termino || !supabaseClient || buscandoEnSupabase) return;

  const tLower = termino.toLowerCase();
  const coincidenciaLocal = listaLimpiezas.some(r => 
    (r.cedula || "").toLowerCase().includes(tLower) || 
    (r.agente || "").toLowerCase().includes(tLower)
  );

  // Si ya se encontró en memoria local, no gastar llamada a menos que se fuerce
  if (coincidenciaLocal && !terminoForzado) return;

  buscandoEnSupabase = true;
  const tbody = document.getElementById("tablaSheetBody");
  if (tbody) {
    const avisoBuscando = document.createElement("tr");
    avisoBuscando.id = "filaBuscandoSupabase";
    avisoBuscando.innerHTML = `<td colspan="9" style="text-align:center; padding: 12px; color: #90caf9; background: rgba(33, 150, 243, 0.1);">🔎 Buscando "${termino}" en el historial de Supabase...</td>`;
    tbody.prepend(avisoBuscando);
  }

  try {
    const { data, error } = await supabaseClient
      .from("control_limpiezas")
      .select("id, marca_temporal, monto, agente, cedula, cero_pagos, soporte, categoria, motivo, en_proceso, created_at")
      .or(`cedula.ilike.%${termino}%,agente.ilike.%${termino}%`)
      .order("created_at", { ascending: false })
      .limit(50);

    const filaAviso = document.getElementById("filaBuscandoSupabase");
    if (filaAviso) filaAviso.remove();

    if (!error && data && data.length > 0) {
      let agregados = 0;
      data.forEach(item => {
        if (!listaLimpiezas.some(x => x.id === item.id)) {
          listaLimpiezas.push(mapearRegistroLimpieza(item));
          agregados++;
        }
      });

      renderizarTablaSheet();
      if (agregados > 0) {
        notificar("info", "Búsqueda Completada", `Se cargaron <strong>${agregados}</strong> registro(s) anterior(es) desde Supabase.`);
      }
    } else if (!coincidenciaLocal) {
      notificar("warning", "Sin Resultados", `No se encontraron registros para "${termino}" en Supabase.`);
    }
  } catch (err) {
    console.warn("Error buscando en Supabase:", err);
  } finally {
    buscandoEnSupabase = false;
    const filaAviso = document.getElementById("filaBuscandoSupabase");
    if (filaAviso) filaAviso.remove();
  }
}

async function editarCedulaDirecta(rowId) {
  if (!esEditor()) {
    notificar("error", "Acceso Denegado", "Solo los editores pueden modificar cédulas.");
    return;
  }
  const item = listaLimpiezas.find(x => x.id === rowId);
  if (!item) return;

  const nueva = (typeof mostrarModalPrompt === "function")
    ? await mostrarModalPrompt({
        tipo: "info",
        icono: "🪪",
        titulo: "Modificar número de cédula",
        subtitulo: "Actualizar datos en la hoja de control",
        mensaje: "Ingresa el nuevo número de identificación o cédula del cliente:",
        valorInicial: item.cedula || "",
        placeholder: "Ej: 110620997",
        textoConfirmar: "Aceptar",
        textoCancelar: "Cancelar"
      })
    : prompt("Modificar número de cédula:", item.cedula || "");
  if (nueva === null) return;

  const valorFinal = nueva.trim();
  if (!valorFinal) {
    notificar("warning", "Cédula Requerida", "El número de cédula no puede estar vacío.");
    return;
  }

  await actualizarCedulaFila(rowId, valorFinal);
}

async function actualizarCedulaFila(id, nuevaCedulaRaw) {
  if (!esEditor()) {
    notificar("error", "Acceso Denegado", "Solo los editores pueden modificar cédulas.");
    renderizarTablaSheet();
    return;
  }

  const item = listaLimpiezas.find(x => x.id === id);
  if (!item) return;

  const valorFinal = (nuevaCedulaRaw || "").trim();
  if (!valorFinal) {
    notificar("warning", "Cédula Requerida", "La cédula no puede quedar vacía.");
    return;
  }

  if (item.cedula !== valorFinal) {
    const cedulaAnterior = item.cedula;
    item.cedula = valorFinal;
    guardarLimpiezasLocalmente();
    renderizarTablaSheet();

    if (supabaseClient) {
      (async () => {
        try {
          await supabaseClient.from("control_limpiezas").update({ cedula: valorFinal }).eq("id", id);
        } catch (err) {
          console.error("Error actualizando cédula en Supabase:", err);
        }
      })();
    }

    notificar("success", "Cédula Modificada", `Cédula actualizada de <strong>${cedulaAnterior}</strong> a <strong>${valorFinal}</strong>.`);
  }
}

async function actualizarMontoFila(id, nuevoMontoRaw, inputElem) {
  if (!esEditor()) {
    notificar("error", "Acceso Denegado", "Solo los editores pueden modificar montos.");
    renderizarTablaSheet();
    return;
  }

  const item = listaLimpiezas.find(x => x.id === id);
  if (!item) return;

  const valorLimpio = (nuevoMontoRaw || "").trim();
  let valorFinal = formatMonto(valorLimpio);
  if (!valorFinal) valorFinal = valorLimpio;
  if (!valorFinal) valorFinal = "0.00";

  if (item.monto !== valorFinal) {
    item.monto = valorFinal;
    if (inputElem) inputElem.value = valorFinal;
    guardarLimpiezasLocalmente();

    if (supabaseClient) {
      (async () => {
        try {
          await supabaseClient.from("control_limpiezas").update({ monto: valorFinal }).eq("id", id);
        } catch (err) {
          console.error("Error actualizando monto en Supabase:", err);
        }
      })();
    }

    notificar("success", "Monto Modificado", `Monto de cédula <strong>${item.cedula}</strong> actualizado a <strong>¢${valorFinal}</strong>.`);
  }
}

async function actualizarColumna(id, campo, valor, selectElem) {
  if (!esEditor()) {
    notificar("error", "Acceso Denegado", "No tienes permisos de editor para modificar esta hoja.");
    renderizarTablaSheet();
    return;
  }

  const item = listaLimpiezas.find(x => x.id === id);
  if (!item) return;

  item[campo] = valor;

  // Si ya tiene soporte asignado, se limpia el badge de en proceso
  if (campo === "soporte" && valor) {
    item.enProceso = "";
    if (canalRealtime) {
      try {
        canalRealtime.send({
          type: 'broadcast',
          event: 'en_proceso_sync',
          payload: { id: id, enProceso: "" }
        });
      } catch(e){}
    }
  }

  // Guardar en memoria y localStorage inmediatamente
  guardarLimpiezasLocalmente();

  // Reproducir sonido según la categoría seleccionada en la hoja de control
  if (campo === "categoria") {
    const valCatLower = String(valor || "").trim().toLowerCase();
    if (valCatLower.includes("no procede")) {
      reproducirSonidoNoProcede();
    } else if (valCatLower.includes("control de altas")) {
      reproducirSonidoControlAltas();
    }
  }

  // Actualización visual directa e instantánea sin destruir el DOM (0ms de retraso)
  if (selectElem) {
    if (campo === "soporte") {
      selectElem.className = `sheet-pill-btn ${obtenerClaseSoporte(valor)}`;
      selectElem.setAttribute("data-valor", valor || "");
      const lbl = selectElem.querySelector(".sheet-pill-label");
      if (lbl) lbl.textContent = valor || "";
      const inlineSop = (valor && typeof obtenerEstiloInlineSoporte === "function") ? obtenerEstiloInlineSoporte(valor) : "";
      selectElem.style.cssText = inlineSop ? `min-width: 125px; ${inlineSop}` : "min-width: 125px;";
      if (valor) {
        const tr = selectElem.closest("tr");
        if (tr) {
          const badge = tr.querySelector(".badge-en-proceso");
          if (badge) badge.remove();
        }
      }
    }
    else if (campo === "categoria") {
      selectElem.className = `sheet-pill-btn ${obtenerClaseCategoria(valor)}`;
      selectElem.setAttribute("data-valor", valor || "");
      const lbl = selectElem.querySelector(".sheet-pill-label");
      if (lbl) lbl.textContent = valor || "";
      const inlineCat = (valor && typeof obtenerEstiloInlineCategoria === "function") ? obtenerEstiloInlineCategoria(valor) : "";
      selectElem.style.cssText = inlineCat ? `min-width: 155px; ${inlineCat}` : "min-width: 155px;";
    }
    else if (campo === "motivo") {
      selectElem.className = `sheet-pill-btn ${obtenerClaseMotivo(valor)}`;
      selectElem.setAttribute("data-valor", valor || "");
      const lbl = selectElem.querySelector(".sheet-pill-label");
      if (lbl) lbl.textContent = valor || "";
    }
  } else {
    renderizarTablaSheet(false);
  }

  if (vistaActual === "estadisticas") {
    actualizarEstadisticasYTablaDinamica();
  }

  // Sincronizar en segundo plano con Supabase de forma no bloqueante (Fire-and-forget)
  if (supabaseClient) {
    const updateObj = {};
    if (campo === "monto") updateObj.monto = valor;
    if (campo === "soporte") {
      updateObj.soporte = valor;
      if (valor) updateObj.en_proceso = "";
    }
    if (campo === "categoria") updateObj.categoria = valor;
    if (campo === "motivo") updateObj.motivo = valor;

    (async () => {
      try {
        const { error } = await supabaseClient.from("control_limpiezas").update(updateObj).eq("id", id);
        if (error) {
          console.warn("Reintentando update sin en_proceso:", error.message);
          delete updateObj.en_proceso;
          await supabaseClient.from("control_limpiezas").update(updateObj).eq("id", id);
        }
      } catch(e) {
        console.warn("Update Supabase error:", e);
      }
    })();
  }
}

async function eliminarRegistro(id) {
  if (!esEditor()) {
    notificar("error", "Acceso Denegado", "Solo los editores autorizados pueden eliminar filas.");
    return;
  }
  const item = listaLimpiezas.find(x => x.id === id);
  const cedulaInfo = item && item.cedula ? ` para la cédula ${item.cedula}` : "";
  let detalleFactura = (item && item.factura && item.factura !== "-") ? ` la limpieza con factura <strong>${typeof escapeHTML === 'function' ? escapeHTML(item.factura) : item.factura}</strong>` : "";
  let detalleTexto = detalleFactura || (item && item.cedula ? ` este registro para la cédula <strong>${typeof escapeHTML === 'function' ? escapeHTML(item.cedula) : item.cedula}</strong>` : ` este registro`);
  const confirmar = (typeof mostrarModalConfirmacion === "function")
    ? await mostrarModalConfirmacion({
        titulo: "Confirmar eliminación",
        subtitulo: "Esta acción es irreversible",
        mensaje: `¿Estás seguro de que deseas eliminar${detalleTexto}? Se borrará permanentemente de la base de datos.`,
        textoConfirmar: "Sí, eliminar",
        textoCancelar: "Cancelar"
      })
    : confirm(`¿Estás seguro de que deseas eliminar este registro${cedulaInfo}? Esta acción no se puede deshacer.`);
  if (!confirmar) return;

  listaLimpiezas = listaLimpiezas.filter(x => x.id !== id);
  guardarLimpiezasLocalmente();

  if (supabaseClient) {
    await supabaseClient.from("control_limpiezas").delete().eq("id", id);
  }

  renderizarTablaSheet();
  notificar("info", "Fila Eliminada", `Registro${cedulaInfo} borrado de la hoja de control.`);
}

// ==========================================
// EXPORTACIÓN A CSV CON RANGO DE FECHAS
// ==========================================
function abrirModalExportarCSV() {
  const modal = document.getElementById("modalExportarCSV");
  if (!modal) {
    ejecutarDescargaCSV();
    return;
  }
  document.getElementById("csvFechaDesde").value = "";
  document.getElementById("csvFechaHasta").value = "";
  actualizarContadorCSV();
  modal.style.display = "flex";
}

function cerrarModalExportarCSV() {
  const modal = document.getElementById("modalExportarCSV");
  if (modal) modal.style.display = "none";
}

function setRangoRapidoCSV(tipo) {
  const hoy = new Date();
  const pad = n => String(n).padStart(2, '0');
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  let desde = new Date();
  let hasta = new Date();

  if (tipo === "hoy") {
    // Hoy
  } else if (tipo === "semana") {
    desde.setDate(hoy.getDate() - 7);
  } else if (tipo === "mes") {
    desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  } else if (tipo === "todo") {
    document.getElementById("csvFechaDesde").value = "";
    document.getElementById("csvFechaHasta").value = "";
    actualizarContadorCSV();
    return;
  }

  document.getElementById("csvFechaDesde").value = fmt(desde);
  document.getElementById("csvFechaHasta").value = fmt(hasta);
  actualizarContadorCSV();
}

function extraerFechaDeRegistro(marcaTemporalStr) {
  if (!marcaTemporalStr || marcaTemporalStr === "-") return null;
  const s = String(marcaTemporalStr).trim();
  const fechaParte = s.split(" ")[0];

  if (fechaParte.includes("/")) {
    const p = fechaParte.split("/");
    if (p.length === 3) {
      const d = parseInt(p[0], 10);
      const m = parseInt(p[1], 10) - 1;
      const y = parseInt(p[2], 10);
      return new Date(y, m, d);
    }
  } else if (fechaParte.includes("-")) {
    const p = fechaParte.split("-");
    if (p.length === 3) {
      if (p[0].length === 4) {
        return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
      } else {
        return new Date(parseInt(p[2], 10), parseInt(p[1], 10) - 1, parseInt(p[0], 10));
      }
    }
  }
  return null;
}

function obtenerRegistrosFiltradosPorFecha(desdeStr, hastaStr) {
  let registros = [...listaLimpiezas];

  let fDesde = null;
  let fHasta = null;

  if (desdeStr) {
    const [y, m, d] = desdeStr.split("-").map(Number);
    fDesde = new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  if (hastaStr) {
    const [y, m, d] = hastaStr.split("-").map(Number);
    fHasta = new Date(y, m - 1, d, 23, 59, 59, 999);
  }

  if (fDesde || fHasta) {
    registros = registros.filter(r => {
      const fechaReg = extraerFechaDeRegistro(r.marcaTemporal);
      if (!fechaReg) return true;
      if (fDesde && fechaReg < fDesde) return false;
      if (fHasta && fechaReg > fHasta) return false;
      return true;
    });
  }

  return registros;
}

let debounceContadorCSV = null;
async function actualizarContadorCSV() {
  const desde = document.getElementById("csvFechaDesde")?.value || "";
  const hasta = document.getElementById("csvFechaHasta")?.value || "";
  const infoElem = document.getElementById("csvInfoRegistros") || document.getElementById("contadorFilasCSV");
  if (!infoElem) return;

  if (!supabaseClient) {
    const filtrados = obtenerRegistrosFiltradosPorFecha(desde, hasta);
    infoElem.innerHTML = `📊 Registros a exportar: <strong>${filtrados.length}</strong> (Modo Local)`;
    return;
  }

  infoElem.innerHTML = `⏳ Calculando registros en Supabase...`;

  clearTimeout(debounceContadorCSV);
  debounceContadorCSV = setTimeout(async () => {
    try {
      let query = supabaseClient.from("control_limpiezas").select("*", { count: "exact", head: true });
      if (desde) query = query.gte("created_at", `${desde}T00:00:00`);
      if (hasta) query = query.lte("created_at", `${hasta}T23:59:59`);

      const { count, error } = await query;
      if (!error && count !== null) {
        infoElem.innerHTML = `📊 Registros encontrados en Supabase: <strong>${count.toLocaleString()}</strong> limpiezas`;
      } else {
        const filtrados = obtenerRegistrosFiltradosPorFecha(desde, hasta);
        infoElem.innerHTML = `📊 Registros a exportar: <strong>${filtrados.length}</strong>`;
      }
    } catch(e) {
      const filtrados = obtenerRegistrosFiltradosPorFecha(desde, hasta);
      infoElem.innerHTML = `📊 Registros a exportar: <strong>${filtrados.length}</strong>`;
    }
  }, 350);
}

async function ejecutarDescargaCSV() {
  const desde = document.getElementById("csvFechaDesde")?.value || "";
  const hasta = document.getElementById("csvFechaHasta")?.value || "";
  const infoElem = document.getElementById("csvInfoRegistros");

  if (infoElem) {
    infoElem.innerHTML = `⏳ Preparando descarga desde Supabase...`;
  }

  let registros = [];
  try {
    if (supabaseClient) {
      let queryBase = supabaseClient
        .from("control_limpiezas")
        .select("marca_temporal, monto, agente, cedula, cero_pagos, soporte, categoria, motivo, created_at")
        .order("created_at", { ascending: false });

      if (desde) queryBase = queryBase.gte("created_at", `${desde}T00:00:00`);
      if (hasta) queryBase = queryBase.lte("created_at", `${hasta}T23:59:59`);

      let offset = 0;
      let lote = 1000;
      while (true) {
        const { data, error } = await queryBase.range(offset, offset + lote - 1);
        if (error || !data || data.length === 0) break;
        registros.push(...data);
        if (data.length < lote) break;
        offset += lote;
      }
    } else {
      registros = obtenerRegistrosFiltradosPorFecha(desde, hasta);
    }
  } catch(e) {
    console.warn("Fallo descarga Supabase, usando local:", e);
    registros = obtenerRegistrosFiltradosPorFecha(desde, hasta);
  }

  if (registros.length === 0) {
    if (infoElem) infoElem.innerHTML = `⚠️ No se encontraron registros en ese rango.`;
    notificar("warning", "Sin Datos", "No hay registros en el rango de fechas seleccionado.");
    return;
  }

  let csvContent = "\uFEFFMarca temporal,Monto,Agente,Cedula,Cero Pagos,Soporte,Categoria,Motivo\n";

  registros.forEach(r => {
    const marcaRaw = r.marca_temporal || r.marcaTemporal || "";
    const marca = `"${normalizarFechaMarcaTemporal(marcaRaw).replace(/"/g, '""')}"`;
    const monto = `"${(r.monto || '').replace(/"/g, '""')}"`;
    const agente = `"${(r.agente || '').replace(/"/g, '""')}"`;
    const cedula = `"${(r.cedula || '').replace(/"/g, '""')}"`;
    const ceroPagos = (r.cero_pagos || r.ceroPagos) ? "TRUE" : "FALSE";
    const soporte = `"${(r.soporte || '').replace(/"/g, '""')}"`;
    const cat = `"${(r.categoria || '').replace(/"/g, '""')}"`;
    const mot = `"${(r.motivo || '').replace(/"/g, '""')}"`;

    csvContent += `${marca},${monto},${agente},${cedula},${ceroPagos},${soporte},${cat},${mot}\n`;
  });

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  let rangoInfo = "";
  if (desde && hasta) rangoInfo = `_${desde}_a_${hasta}`;
  else if (desde) rangoInfo = `_desde_${desde}`;
  else if (hasta) rangoInfo = `_hasta_${hasta}`;
  else rangoInfo = `_completo`;

  link.setAttribute("href", url);
  link.setAttribute("download", `Control_Limpiezas${rangoInfo}_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  cerrarModalExportarCSV();
  notificar("success", "Exportación Exitosa", `Se descargaron <strong>${registros.length}</strong> registros en CSV.`);
}

function exportarLimpiezasCSV() {
  abrirModalExportarCSV();
}

// ==========================================
// GESTOR VISUAL DE SOPORTE Y PALETA DE COLORES
// ==========================================
let _soporteTempLista = [];
let _nuevoSoporteColor = "#ce93d8";
let _paletaFilaAbierta = -1;

function abrirModalConfigSoporte() {
  if (!esEditor()) {
    notificar("error", "Acceso Restringido", "Solo administradores y editores pueden modificar los agentes de Soporte.");
    return;
  }
  const modal = document.getElementById("modalConfigSoporte");
  if (!modal) return;

  _soporteTempLista = (Array.isArray(listaSoporteConfig) ? listaSoporteConfig : SOPORTE_DEFAULT).map(s => ({
    nombre: s.nombre,
    color: s.color
  }));
  _paletaFilaAbierta = -1;
  _nuevoSoporteColor = "#ce93d8";

  const inpNombre = document.getElementById("txtNuevoSoporteNombre");
  const inpPicker = document.getElementById("colorNuevoSoportePicker");
  if (inpNombre) inpNombre.value = "";
  if (inpPicker) inpPicker.value = _nuevoSoporteColor;

  renderizarPaletaNuevoSoporte();
  actualizarPreviewNuevoSoporte();
  renderizarListaSoporteAdminUI();
  modal.style.display = "flex";
}

function cerrarModalConfigSoporte() {
  const modal = document.getElementById("modalConfigSoporte");
  if (modal) modal.style.display = "none";
}

function renderizarPaletaNuevoSoporte() {
  const cont = document.getElementById("paletaNuevoSoporte");
  if (!cont || typeof PALETA_COLORES_SOPORTE === "undefined") return;

  cont.innerHTML = PALETA_COLORES_SOPORTE.map(c => {
    const activo = c.hex.toLowerCase() === _nuevoSoporteColor.toLowerCase();
    return `<button type="button" class="soporte-color-swatch ${activo ? 'active' : ''}" style="background: ${c.hex};" title="${c.nombre} (${c.hex})" onclick="seleccionarColorNuevoSoporte('${c.hex}')"></button>`;
  }).join("");
}

function seleccionarColorNuevoSoporte(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim())) return;
  _nuevoSoporteColor = hex.trim();
  const inpPicker = document.getElementById("colorNuevoSoportePicker");
  if (inpPicker && inpPicker.value.toLowerCase() !== _nuevoSoporteColor.toLowerCase()) {
    inpPicker.value = _nuevoSoporteColor;
  }
  renderizarPaletaNuevoSoporte();
  actualizarPreviewNuevoSoporte();
}

function actualizarPreviewNuevoSoporte() {
  const preview = document.getElementById("previewNuevoSoportePill");
  const inpNombre = document.getElementById("txtNuevoSoporteNombre");
  if (!preview) return;
  const nombre = (inpNombre?.value || "").trim() || "Vista previa";
  const lbl = preview.querySelector(".sheet-pill-label");
  if (lbl) lbl.textContent = nombre;
  preview.style.cssText = `min-width: 120px; background: ${_nuevoSoporteColor} !important; background-color: ${_nuevoSoporteColor} !important; color: #ffffff !important; font-weight: bold !important; border-color: transparent !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important; cursor: default;`;
}

function agregarAgenteSoporteTemp() {
  const inpNombre = document.getElementById("txtNuevoSoporteNombre");
  const nombre = (inpNombre?.value || "").trim();
  if (!nombre) {
    notificar("warning", "Nombre requerido", "Escribe el nombre del nuevo agente de soporte.");
    inpNombre?.focus();
    return;
  }
  const yaExiste = _soporteTempLista.some(s => s.nombre.trim().toLowerCase() === nombre.toLowerCase());
  if (yaExiste) {
    notificar("warning", "Ya existe", `<strong>${typeof escapeHTML === 'function' ? escapeHTML(nombre) : nombre}</strong> ya está en la lista de soporte.`);
    return;
  }
  _soporteTempLista.push({ nombre, color: _nuevoSoporteColor });
  if (inpNombre) inpNombre.value = "";
  _paletaFilaAbierta = -1;
  actualizarPreviewNuevoSoporte();
  renderizarListaSoporteAdminUI();
}

function moverAgenteSoporteTemp(index, delta) {
  const destino = index + delta;
  if (destino < 0 || destino >= _soporteTempLista.length) return;
  const temp = _soporteTempLista[index];
  _soporteTempLista[index] = _soporteTempLista[destino];
  _soporteTempLista[destino] = temp;
  if (_paletaFilaAbierta === index) _paletaFilaAbierta = destino;
  else if (_paletaFilaAbierta === destino) _paletaFilaAbierta = index;
  renderizarListaSoporteAdminUI();
}

function cambiarNombreAgenteSoporteTemp(index, valor) {
  if (!_soporteTempLista[index]) return;
  _soporteTempLista[index].nombre = valor;
  const pillLbl = document.getElementById(`soporteAdminPreviewLbl_${index}`);
  if (pillLbl) pillLbl.textContent = valor.trim() || "Sin nombre";
}

function cambiarColorAgenteSoporteTemp(index, hex) {
  if (!_soporteTempLista[index] || !/^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim())) return;
  _soporteTempLista[index].color = hex.trim();
  const pill = document.getElementById(`soporteAdminPreview_${index}`);
  if (pill) {
    pill.style.background = hex;
    pill.style.backgroundColor = hex;
  }
  const picker = document.getElementById(`soporteAdminPicker_${index}`);
  if (picker && picker.value.toLowerCase() !== hex.toLowerCase()) {
    picker.value = hex;
  }
  const swatchesCont = document.getElementById(`soporteAdminSwatches_${index}`);
  if (swatchesCont) {
    swatchesCont.querySelectorAll(".soporte-color-swatch").forEach(btn => {
      const btnHex = (btn.getAttribute("data-hex") || "").toLowerCase();
      btn.classList.toggle("active", btnHex === hex.toLowerCase());
    });
  }
}

function togglePaletaFilaSoporte(index) {
  _paletaFilaAbierta = (_paletaFilaAbierta === index) ? -1 : index;
  renderizarListaSoporteAdminUI();
}

function eliminarAgenteSoporteTemp(index) {
  if (_soporteTempLista.length <= 1) {
    notificar("warning", "Mínimo requerido", "Debe haber al menos un agente en el selector de soporte.");
    return;
  }
  _soporteTempLista.splice(index, 1);
  if (_paletaFilaAbierta === index) _paletaFilaAbierta = -1;
  else if (_paletaFilaAbierta > index) _paletaFilaAbierta--;
  renderizarListaSoporteAdminUI();
}

function restaurarSoportePredeterminadoTemp() {
  _soporteTempLista = SOPORTE_DEFAULT.map(s => ({ ...s }));
  _paletaFilaAbierta = -1;
  renderizarListaSoporteAdminUI();
  notificar("info", "Lista Restaurada", "Se cargaron los valores predeterminados. Presiona Guardar Cambios para aplicarlos.");
}

function renderizarListaSoporteAdminUI() {
  const cont = document.getElementById("listaSoporteAdminUI");
  if (!cont) return;
  if (!_soporteTempLista.length) {
    cont.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-muted); font-size:0.85rem;">No hay agentes configurados.</div>`;
    return;
  }

  cont.innerHTML = _soporteTempLista.map((s, idx) => {
    const nombreEsc = (typeof escapeHTML === "function") ? escapeHTML(s.nombre) : s.nombre;
    const swatchesHTML = (typeof PALETA_COLORES_SOPORTE !== "undefined" ? PALETA_COLORES_SOPORTE : []).map(c => {
      const activo = c.hex.toLowerCase() === s.color.toLowerCase();
      return `<button type="button" class="soporte-color-swatch ${activo ? 'active' : ''}" data-hex="${c.hex}" style="background: ${c.hex};" title="${c.nombre} (${c.hex})" onclick="cambiarColorAgenteSoporteTemp(${idx}, '${c.hex}')"></button>`;
    }).join("");

    return `
      <div class="soporte-admin-item">
        <div class="soporte-admin-row">
          <div class="soporte-admin-order">
            <span class="soporte-pos-badge" title="Posición #${idx + 1}">${idx + 1}</span>
            <div class="soporte-pos-btns">
              <button type="button" class="soporte-pos-btn" onclick="moverAgenteSoporteTemp(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="Subir posición">▲</button>
              <button type="button" class="soporte-pos-btn" onclick="moverAgenteSoporteTemp(${idx}, 1)" ${idx === _soporteTempLista.length - 1 ? 'disabled' : ''} title="Bajar posición">▼</button>
            </div>
          </div>

          <input type="text" class="soporte-admin-name-input" value="${nombreEsc}" oninput="cambiarNombreAgenteSoporteTemp(${idx}, this.value)" placeholder="Nombre">

          <span id="soporteAdminPreview_${idx}" class="sheet-pill-btn" style="min-width: 105px; background: ${s.color} !important; background-color: ${s.color} !important; color: #ffffff !important; font-weight: bold !important; border-color: transparent !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important; cursor: default; flex-shrink: 0;">
            <span id="soporteAdminPreviewLbl_${idx}" class="sheet-pill-label">${nombreEsc || 'Sin nombre'}</span>
          </span>

          <div class="soporte-admin-actions">
            <input type="color" id="soporteAdminPicker_${idx}" class="soporte-color-input" value="${s.color}" oninput="cambiarColorAgenteSoporteTemp(${idx}, this.value)" title="Elegir cualquier color">
            <button type="button" class="btn-soporte-paleta ${_paletaFilaAbierta === idx ? 'active' : ''}" onclick="togglePaletaFilaSoporte(${idx})" title="Abrir paleta de colores">🎨</button>
            <button type="button" class="btn-soporte-del" onclick="eliminarAgenteSoporteTemp(${idx})" title="Quitar del selector">🗑️</button>
          </div>
        </div>
        ${_paletaFilaAbierta === idx ? `
          <div class="soporte-admin-palette-drawer" id="soporteAdminSwatches_${idx}">
            <span style="font-size: 0.74rem; color: var(--text-muted); margin-right: 4px;">Paleta rápida:</span>
            ${swatchesHTML}
          </div>
        ` : ''}
      </div>
    `;
  }).join("");
}

async function guardarConfigSoporte() {
  const limpios = _soporteTempLista
    .map(s => ({
      nombre: String(s.nombre || "").trim(),
      color: /^#[0-9a-fA-F]{6}$/.test(String(s.color || "").trim()) ? s.color.trim() : "#90a4ae"
    }))
    .filter(s => s.nombre.length > 0);

  if (limpios.length === 0) {
    notificar("warning", "Lista vacía", "Agrega al menos un agente válido antes de guardar.");
    return;
  }

  // Verificar duplicados
  const vistos = new Set();
  for (const item of limpios) {
    const key = item.nombre.toLowerCase();
    if (vistos.has(key)) {
      notificar("warning", "Nombre duplicado", `El nombre <strong>${typeof escapeHTML === 'function' ? escapeHTML(item.nombre) : item.nombre}</strong> está repetido.`);
      return;
    }
    vistos.add(key);
  }

  listaSoporteConfig = limpios;
  const jsonStr = JSON.stringify(listaSoporteConfig);
  try {
    localStorage.setItem(STORAGE_KEY_SOPORTE_CONFIG, jsonStr);
  } catch (e) {}

  reconstruirOpcionesSoporte();
  cerrarModalConfigSoporte();
  renderizarTablaSheet(false);
  if (typeof vistaActual !== "undefined" && vistaActual === "estadisticas" && typeof actualizarEstadisticasYTablaDinamica === "function") {
    actualizarEstadisticasYTablaDinamica();
  }

  // Guardar en Supabase para que todos los usuarios vean los cambios
  if (supabaseClient) {
    try {
      await supabaseClient.from("usuarios_permisos").upsert({
        usuario: "__config_soporte__",
        nombre: jsonStr,
        password: "__locked_system_config__",
        rol: "solicitante",
        activo: false
      }, { onConflict: "usuario" });
    } catch (e) {
      console.warn("Aviso guardando configuración de soporte en Supabase:", e);
    }

    if (canalRealtime) {
      try {
        canalRealtime.send({
          type: "broadcast",
          event: "soporte_config_sync",
          payload: { lista: listaSoporteConfig }
        });
      } catch (e) {}
    }
  }

  notificar("success", "Soporte Actualizado", "El selector, orden y colores de Soporte se actualizaron correctamente.");
}

// ==========================================
// GESTOR VISUAL DE CATEGORÍAS Y PALETA DE COLORES
// ==========================================
let _categoriasTempLista = [];
let _nuevaCategoriaColor = "#64b5f6";
let _paletaCategoriaAbierta = -1;

function abrirModalConfigCategorias() {
  if (!esEditor()) {
    notificar("error", "Acceso Restringido", "Solo administradores y editores pueden modificar las Categorías.");
    return;
  }
  const modal = document.getElementById("modalConfigCategorias");
  if (!modal) return;

  const base = (typeof listaCategoriasConfig !== "undefined" && Array.isArray(listaCategoriasConfig))
    ? listaCategoriasConfig
    : CATEGORIAS_DEFAULT;

  _categoriasTempLista = base.map(c => ({
    valor: c.valor,
    texto: c.texto || c.valor,
    color: c.color
  }));
  _paletaCategoriaAbierta = -1;
  _nuevaCategoriaColor = "#64b5f6";

  const inpNombre = document.getElementById("txtNuevaCategoriaNombre");
  const inpPicker = document.getElementById("colorNuevaCategoriaPicker");
  if (inpNombre) inpNombre.value = "";
  if (inpPicker) inpPicker.value = _nuevaCategoriaColor;

  renderizarPaletaNuevaCategoria();
  actualizarPreviewNuevaCategoria();
  renderizarListaCategoriasAdminUI();
  modal.style.display = "flex";
}

function cerrarModalConfigCategorias() {
  const modal = document.getElementById("modalConfigCategorias");
  if (modal) modal.style.display = "none";
}

function renderizarPaletaNuevaCategoria() {
  const cont = document.getElementById("paletaNuevaCategoria");
  if (!cont || typeof PALETA_COLORES_CATEGORIA === "undefined") return;

  cont.innerHTML = PALETA_COLORES_CATEGORIA.map(c => {
    const activo = c.hex.toLowerCase() === _nuevaCategoriaColor.toLowerCase();
    return `<button type="button" class="soporte-color-swatch ${activo ? 'active' : ''}" style="background: ${c.hex};" title="${c.nombre} (${c.hex})" onclick="seleccionarColorNuevaCategoria('${c.hex}')"></button>`;
  }).join("");
}

function seleccionarColorNuevaCategoria(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim())) return;
  _nuevaCategoriaColor = hex.trim();
  const inpPicker = document.getElementById("colorNuevaCategoriaPicker");
  if (inpPicker && inpPicker.value.toLowerCase() !== _nuevaCategoriaColor.toLowerCase()) {
    inpPicker.value = _nuevaCategoriaColor;
  }
  renderizarPaletaNuevaCategoria();
  actualizarPreviewNuevaCategoria();
}

function actualizarPreviewNuevaCategoria() {
  const preview = document.getElementById("previewNuevaCategoriaPill");
  const inpNombre = document.getElementById("txtNuevaCategoriaNombre");
  if (!preview) return;
  const nombre = (inpNombre?.value || "").trim() || "Vista previa";
  const lbl = preview.querySelector(".sheet-pill-label");
  if (lbl) lbl.textContent = nombre;
  preview.style.cssText = `min-width: 135px; background: ${_nuevaCategoriaColor} !important; background-color: ${_nuevaCategoriaColor} !important; color: #ffffff !important; font-weight: bold !important; border-color: transparent !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important; cursor: default;`;
}

function agregarCategoriaTemp() {
  const inpNombre = document.getElementById("txtNuevaCategoriaNombre");
  const valor = (inpNombre?.value || "").trim();
  if (!valor) {
    notificar("warning", "Nombre requerido", "Escribe el nombre de la nueva categoría.");
    inpNombre?.focus();
    return;
  }
  const yaExiste = _categoriasTempLista.some(c => c.valor.trim().toLowerCase() === valor.toLowerCase());
  if (yaExiste) {
    notificar("warning", "Ya existe", `La categoría <strong>${typeof escapeHTML === 'function' ? escapeHTML(valor) : valor}</strong> ya está en la lista.`);
    return;
  }
  _categoriasTempLista.push({ valor, texto: valor, color: _nuevaCategoriaColor });
  if (inpNombre) inpNombre.value = "";
  _paletaCategoriaAbierta = -1;
  actualizarPreviewNuevaCategoria();
  renderizarListaCategoriasAdminUI();
}

function moverCategoriaTemp(index, delta) {
  const destino = index + delta;
  if (destino < 0 || destino >= _categoriasTempLista.length) return;
  const temp = _categoriasTempLista[index];
  _categoriasTempLista[index] = _categoriasTempLista[destino];
  _categoriasTempLista[destino] = temp;
  if (_paletaCategoriaAbierta === index) _paletaCategoriaAbierta = destino;
  else if (_paletaCategoriaAbierta === destino) _paletaCategoriaAbierta = index;
  renderizarListaCategoriasAdminUI();
}

function cambiarNombreCategoriaTemp(index, valorNuevo) {
  if (!_categoriasTempLista[index]) return;
  const prevValor = _categoriasTempLista[index].valor || "";
  const prevTexto = _categoriasTempLista[index].texto || "";
  _categoriasTempLista[index].valor = valorNuevo;
  if (prevValor.startsWith("Masiva (") && String(valorNuevo).trim().startsWith("Masiva (") && prevTexto === "Masiva") {
    _categoriasTempLista[index].texto = "Masiva";
  } else {
    _categoriasTempLista[index].texto = valorNuevo;
  }
  const pillLbl = document.getElementById(`categoriaAdminPreviewLbl_${index}`);
  if (pillLbl) pillLbl.textContent = (_categoriasTempLista[index].texto || valorNuevo).trim() || "Sin nombre";
}

function cambiarColorCategoriaTemp(index, hex) {
  if (!_categoriasTempLista[index] || !/^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim())) return;
  _categoriasTempLista[index].color = hex.trim();
  const pill = document.getElementById(`categoriaAdminPreview_${index}`);
  if (pill) {
    pill.style.background = hex;
    pill.style.backgroundColor = hex;
  }
  const picker = document.getElementById(`categoriaAdminPicker_${index}`);
  if (picker && picker.value.toLowerCase() !== hex.toLowerCase()) {
    picker.value = hex;
  }
  const swatchesCont = document.getElementById(`categoriaAdminSwatches_${index}`);
  if (swatchesCont) {
    swatchesCont.querySelectorAll(".soporte-color-swatch").forEach(btn => {
      const btnHex = (btn.getAttribute("data-hex") || "").toLowerCase();
      btn.classList.toggle("active", btnHex === hex.toLowerCase());
    });
  }
}

function togglePaletaFilaCategoria(index) {
  _paletaCategoriaAbierta = (_paletaCategoriaAbierta === index) ? -1 : index;
  renderizarListaCategoriasAdminUI();
}

function eliminarCategoriaTemp(index) {
  if (_categoriasTempLista.length <= 1) {
    notificar("warning", "Mínimo requerido", "Debe haber al menos una categoría en el selector.");
    return;
  }
  _categoriasTempLista.splice(index, 1);
  if (_paletaCategoriaAbierta === index) _paletaCategoriaAbierta = -1;
  else if (_paletaCategoriaAbierta > index) _paletaCategoriaAbierta--;
  renderizarListaCategoriasAdminUI();
}

function restaurarCategoriasPredeterminadasTemp() {
  _categoriasTempLista = CATEGORIAS_DEFAULT.map(c => ({ valor: c.valor, texto: c.texto, color: c.color }));
  _paletaCategoriaAbierta = -1;
  renderizarListaCategoriasAdminUI();
  notificar("info", "Lista Restaurada", "Se cargaron las categorías predeterminadas. Presiona Guardar Cambios para aplicarlas.");
}

function renderizarListaCategoriasAdminUI() {
  const cont = document.getElementById("listaCategoriasAdminUI");
  if (!cont) return;
  if (!_categoriasTempLista.length) {
    cont.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-muted); font-size:0.85rem;">No hay categorías configuradas.</div>`;
    return;
  }

  cont.innerHTML = _categoriasTempLista.map((c, idx) => {
    const valorEsc = (typeof escapeHTML === "function") ? escapeHTML(c.valor) : c.valor;
    const textoPreviewEsc = (typeof escapeHTML === "function") ? escapeHTML(c.texto || c.valor) : (c.texto || c.valor);
    const swatchesHTML = (typeof PALETA_COLORES_CATEGORIA !== "undefined" ? PALETA_COLORES_CATEGORIA : []).map(col => {
      const activo = col.hex.toLowerCase() === c.color.toLowerCase();
      return `<button type="button" class="soporte-color-swatch ${activo ? 'active' : ''}" data-hex="${col.hex}" style="background: ${col.hex};" title="${col.nombre} (${col.hex})" onclick="cambiarColorCategoriaTemp(${idx}, '${col.hex}')"></button>`;
    }).join("");

    return `
      <div class="soporte-admin-item">
        <div class="soporte-admin-row">
          <div class="soporte-admin-order">
            <span class="soporte-pos-badge" title="Posición #${idx + 1}">${idx + 1}</span>
            <div class="soporte-pos-btns">
              <button type="button" class="soporte-pos-btn" onclick="moverCategoriaTemp(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="Subir posición">▲</button>
              <button type="button" class="soporte-pos-btn" onclick="moverCategoriaTemp(${idx}, 1)" ${idx === _categoriasTempLista.length - 1 ? 'disabled' : ''} title="Bajar posición">▼</button>
            </div>
          </div>

          <input type="text" class="soporte-admin-name-input" value="${valorEsc}" oninput="cambiarNombreCategoriaTemp(${idx}, this.value)" placeholder="Nombre de categoría">

          <span id="categoriaAdminPreview_${idx}" class="sheet-pill-btn" style="min-width: 120px; background: ${c.color} !important; background-color: ${c.color} !important; color: #ffffff !important; font-weight: bold !important; border-color: transparent !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important; cursor: default; flex-shrink: 0;">
            <span id="categoriaAdminPreviewLbl_${idx}" class="sheet-pill-label">${textoPreviewEsc || 'Sin nombre'}</span>
          </span>

          <div class="soporte-admin-actions">
            <input type="color" id="categoriaAdminPicker_${idx}" class="soporte-color-input" value="${c.color}" oninput="cambiarColorCategoriaTemp(${idx}, this.value)" title="Elegir cualquier color">
            <button type="button" class="btn-soporte-paleta ${_paletaCategoriaAbierta === idx ? 'active' : ''}" onclick="togglePaletaFilaCategoria(${idx})" title="Abrir paleta de colores">🎨</button>
            <button type="button" class="btn-soporte-del" onclick="eliminarCategoriaTemp(${idx})" title="Quitar del selector">🗑️</button>
          </div>
        </div>
        ${_paletaCategoriaAbierta === idx ? `
          <div class="soporte-admin-palette-drawer" id="categoriaAdminSwatches_${idx}">
            <span style="font-size: 0.74rem; color: var(--text-muted); margin-right: 4px;">Paleta rápida:</span>
            ${swatchesHTML}
          </div>
        ` : ''}
      </div>
    `;
  }).join("");
}

async function guardarConfigCategorias() {
  const limpias = _categoriasTempLista
    .map(c => {
      const v = String(c.valor || "").trim();
      const t = String(c.texto || "").trim() || v;
      return {
        valor: v,
        texto: t,
        color: /^#[0-9a-fA-F]{6}$/.test(String(c.color || "").trim()) ? c.color.trim() : "#90a4ae"
      };
    })
    .filter(c => c.valor.length > 0);

  if (limpias.length === 0) {
    notificar("warning", "Lista vacía", "Agrega al menos una categoría válida antes de guardar.");
    return;
  }

  const vistos = new Set();
  for (const item of limpias) {
    const key = item.valor.toLowerCase();
    if (vistos.has(key)) {
      notificar("warning", "Categoría duplicada", `La categoría <strong>${typeof escapeHTML === 'function' ? escapeHTML(item.valor) : item.valor}</strong> está repetida.`);
      return;
    }
    vistos.add(key);
  }

  listaCategoriasConfig = limpias;
  const jsonStr = JSON.stringify(listaCategoriasConfig);
  try {
    localStorage.setItem(STORAGE_KEY_CATEGORIAS_CONFIG, jsonStr);
  } catch (e) {}

  reconstruirOpcionesCategoria();
  cerrarModalConfigCategorias();
  renderizarTablaSheet(false);
  if (typeof vistaActual !== "undefined" && vistaActual === "estadisticas" && typeof actualizarEstadisticasYTablaDinamica === "function") {
    actualizarEstadisticasYTablaDinamica();
  }

  if (supabaseClient) {
    try {
      await supabaseClient.from("usuarios_permisos").upsert({
        usuario: "__config_categorias__",
        nombre: jsonStr,
        password: "__locked_system_config__",
        rol: "solicitante",
        activo: false
      }, { onConflict: "usuario" });
    } catch (e) {
      console.warn("Aviso guardando configuración de categorías en Supabase:", e);
    }

    if (canalRealtime) {
      try {
        canalRealtime.send({
          type: "broadcast",
          event: "categorias_config_sync",
          payload: { lista: listaCategoriasConfig }
        });
      } catch (e) {}
    }
  }

  notificar("success", "Categorías Actualizadas", "El selector, orden y colores de Categorías se actualizaron correctamente.");
}
