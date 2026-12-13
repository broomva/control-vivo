"use client";
import { type CSSProperties, useState } from "react";

// SECOP no publica el saldo del fondo. El recorrido es visual, sin montos.
const contratado = 86;
const aporte = 42;

export function Limite() {
  const [retiro, cambiar] = useState(100);
  const limite = 100 - (retiro * aporte) / 100;
  const falta = limite < contratado;
  return (
    <div
      className="cv-cupo cv-cristal"
      style={
        {
          "--tope": `${limite}%`,
          "--contratado": `${contratado}%`,
        } as CSSProperties
      }
    >
      <div className="cv-formula">
        <small>Ilustración sin escala</small>
        <label>
          Dinero que retira el donante
          <input
            type="range"
            value={retiro}
            onChange={(e) => cambiar(e.currentTarget.valueAsNumber)}
            aria-valuetext={
              retiro === 0
                ? "Sin retiro"
                : falta
                  ? "El límite ya no cubre lo contratado"
                  : "El límite cubre lo contratado"
            }
          />
        </label>
        <div className="cv-extremos">
          <span>Nada</span>
          <span>Todo su aporte</span>
        </div>
        <div className="cv-alerta" data-falta={falta} aria-live="polite">
          <span aria-hidden={!falta}>
            Las rayas rojas muestran cuánto falta para cubrir lo contratado. Se
            pausan las nuevas compras de alojamiento.
          </span>
          <span aria-hidden={falta}>
            El límite alcanza para cubrir lo contratado.
          </span>
        </div>
      </div>
      <div className="cv-barras">
        <div>
          <strong>Límite para alojamiento antes del retiro</strong>
          <div className="cv-barra" />
        </div>
        <div>
          <strong>Límite después del retiro</strong>
          <div className="cv-barra cv-menor" />
        </div>
        <div>
          <strong>Valor de los contratos firmados</strong>
          <div className="cv-barra cv-usado" />
        </div>
      </div>
    </div>
  );
}
