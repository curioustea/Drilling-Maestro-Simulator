import { t, tx } from "../../i18n/index.ts";
import React, { useState } from 'react';
import type { Layer } from '../../types/drilling';
import { getRockInformation } from '../../simulation/rockInformation';
import '../../styles/rock-info.css';

export function RockInfoModal({ layer, onClose }: { layer: Layer; onClose: () => void }) {
  const info = getRockInformation(layer);
  return <div className="rock-info-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="rock-info-dialog" role="dialog" aria-modal="true" aria-labelledby="rock-info-title" onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <header><div><h2 id="rock-info-title">{tx(layer.name)}</h2><span>{tx(info.shortName)}{t(" · крепость породы: ")}{tx(layer.hardness.toFixed(1))}{t(" / 5 баллов (")}{tx(info.strength)})</span></div><button autoFocus onClick={onClose} aria-label={t("Закрыть информацию о породе")}>×</button></header>
      <p>{tx(layer.description)}</p><h3>{t("Как бурится эта порода")}</h3><p>{tx(info.behavior)}</p>
      <h3>{t("Почему рекомендуются такие режимы")}</h3><p>{tx(info.wob)}</p><p>{tx(info.rpm)}</p><p>{tx(info.flow)}</p>
      <h3>{t("Устойчивость и осложнения")}</h3><p>{tx(info.density)}</p><p>{tx(info.risk)}</p>
      <small>{t("Числовые окна — настройки текущего игрового сценария. Пояснения описывают основные причинно-следственные связи, а не паспортный режим реальной скважины.")}</small>
    </section>
  </div>;
}

export function RockInfoButton({ layer, onOpen }: { layer: Layer; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return <><button className="rock-info-button" aria-label={tx(t("Информация о породе: {0}", layer.name))} title={t("О породе и рекомендуемых режимах")} onClick={() => { onOpen?.(); setOpen(true); }}>i</button>{tx(open && <RockInfoModal layer={layer} onClose={() => setOpen(false)}/>)}</>;
}
