import { t, tx, numberLocale } from "../i18n/index.ts";
import React, { useEffect, useRef } from 'react';
import { ArrowRight, BookOpen, ChevronRight, CircleHelp, FilePlus2, Play, Settings2, X, Maximize, Minimize, Clock3 } from 'lucide-react';
import type { GraphicsQuality } from './drilling/drillingAnimation';
import type { GamePreferences } from '../config/preferences';
import type { Language } from '../i18n/index.ts';
import { GAME_FEATURES } from '../config/features';
import { version } from '../../package.json';
import '../styles/main-menu.css';

const brandUrl = `${import.meta.env.BASE_URL}icon.svg`;
export const BrandMark = ({ className }: { className?: string }) => <img className={className} src={brandUrl} alt="" aria-hidden="true"/>;

export interface MenuSaveInfo { name: string; wellNumber: string; md: number; completed: boolean; recovered: boolean }
interface MenuProps {
  initialized: boolean; save?: MenuSaveInfo; status: string; busy: boolean;
  language: Language; onLanguage: (language:Language)=>void;
  onDemo: () => void; onNew: () => void; onContinue: () => void; onHelp: () => void;
  onSettings: () => void; onAbout: () => void;
}

function LanguageSelect({language,onLanguage}: {language:Language;onLanguage:(language:Language)=>void}) {
  return <select className="dm-language" aria-label="Language / Язык" value={language} onChange={e=>onLanguage(e.target.value==='en'?'en':'ru')}><option value="ru">RU · Русский</option><option value="en">EN · English</option></select>;
}

function Blueprint() {
  return <div className="dm-blueprint" aria-hidden="true">
    <svg viewBox="0 0 700 590" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="menu-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="#38546b" strokeWidth=".7"/></pattern>
        <pattern id="menu-sand" width="15" height="12" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1" fill="#5d798f"/><circle cx="10" cy="9" r=".8" fill="#5d798f"/></pattern>
        <pattern id="menu-shale" width="32" height="12" patternUnits="userSpaceOnUse"><path d="M0 4h13m5 5h14" stroke="#7790a0" strokeWidth=".8"/></pattern>
        <pattern id="menu-oil" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M-3 3L3-3M0 12L12 0M9 15L15 9" stroke="#d69c3b" strokeWidth="1"/></pattern>
        <linearGradient id="menu-sky" x2="0" y2="1"><stop stopColor="#102439"/><stop offset="1" stopColor="#0b1724"/></linearGradient>
        <linearGradient id="menu-rock" x2="0" y2="1"><stop stopColor="#1c3042"/><stop offset="1" stopColor="#0a1521"/></linearGradient>
        <linearGradient id="menu-horizon"><stop stopColor="#91b4ca" stopOpacity=".15"/><stop offset=".4" stopColor="#91b4ca"/><stop offset="1" stopColor="#91b4ca" stopOpacity=".25"/></linearGradient>
      </defs>
      <rect width="700" height="590" rx="14" fill="url(#menu-sky)"/>
      <rect x="22" y="22" width="656" height="546" rx="4" fill="url(#menu-grid)" opacity=".38"/>
      <path d="M22 185H678V568H22Z" fill="url(#menu-rock)"/>
      <path d="M22 240Q155 214 272 247T510 238Q600 214 678 230V294Q570 282 450 305T230 284Q110 266 22 287Z" fill="#263b4b"/>
      <path d="M22 240Q155 214 272 247T510 238Q600 214 678 230V294Q570 282 450 305T230 284Q110 266 22 287Z" fill="url(#menu-sand)" opacity=".6"/>
      <path d="M22 287Q110 266 230 284T450 305Q570 282 678 294V381Q560 360 463 385T230 354Q110 334 22 364Z" fill="#142636"/>
      <path d="M22 287Q110 266 230 284T450 305Q570 282 678 294V381Q560 360 463 385T230 354Q110 334 22 364Z" fill="url(#menu-shale)" opacity=".35"/>
      <path d="M22 364Q110 334 230 354T463 385Q560 360 678 381V444Q575 423 472 452T230 424Q110 397 22 434Z" fill="#35414a"/>
      <path d="M22 364Q110 334 230 354T463 385Q560 360 678 381V444Q575 423 472 452T230 424Q110 397 22 434Z" fill="url(#menu-sand)" opacity=".44"/>
      <path d="M22 434Q110 397 230 424T472 452Q575 423 678 444V480Q570 459 472 488T230 460Q110 433 22 470Z" fill="#5c4427" stroke="#c59247" strokeWidth="1.2"/>
      <path d="M22 434Q110 397 230 424T472 452Q575 423 678 444V480Q570 459 472 488T230 460Q110 433 22 470Z" fill="url(#menu-oil)" opacity=".72"/>
      <path d="M22 470Q110 433 230 460T472 488Q570 459 678 480V568H22Z" fill="#142d45"/>
      <path d="M22 510Q140 484 270 512T510 520Q600 492 678 507" fill="none" stroke="#3f698c" strokeWidth="1"/>
      <g fill="none" stroke="#58788f" strokeWidth="1.4"><path d="M22 185H678"/><path d="M22 240Q155 214 272 247T510 238Q600 214 678 230"/><path d="M22 287Q110 266 230 284T450 305Q570 282 678 294"/><path d="M22 364Q110 334 230 354T463 385Q560 360 678 381"/></g>
      <g stroke="#7797af" strokeWidth="1.5" fill="none" strokeLinejoin="round">
        <path d="M122 184H310M164 174L200 43H226L262 174ZM200 43H226M190 80H236M180 118H246M169 155H257M190 80L246 118M236 80L180 118M180 118L257 155M246 118L169 155"/>
        <path d="M146 174H280V184H146ZM159 184V201M265 184V201M213 44V186M206 46V60M220 46V60" stroke="#a7bdcb"/>
        <path d="M132 171h-17v-38h-27v39H69M281 164h27v-23h37v43M110 133v-16h7v16M317 141v-12h20v12" stroke="#527086"/>
        <path d="M137 184v12h-32M287 184v12h32M81 169h31M92 146h19M289 163h55" stroke="#527086"/>
      </g>
      <path d="M213 64v120" stroke="#ffc052" strokeWidth="2.5"/>
      <path d="M193 185v72m40-72v72m-34-2v70m28-70v70" fill="none" stroke="#92aab9" strokeWidth="2"/>
      <path d="M213 186V312C213 395 279 444 368 459S499 467 593 466" fill="none" stroke="#020911" strokeWidth="13" strokeLinecap="round"/>
      <path d="M213 186V312C213 395 279 444 368 459S499 467 593 466" fill="none" stroke="#98b7cc" strokeWidth="8" strokeLinecap="round"/>
      <path d="M213 186V312C213 395 279 444 368 459S499 467 593 466" fill="none" stroke="#ffc052" strokeWidth="3.3" strokeLinecap="round"/>
      <path d="M213 312C213 395 279 444 368 459S499 467 593 466" stroke="#fbe2a6" strokeWidth="1.1" fill="none" strokeDasharray="5 10"/>
      <g transform="translate(593 466)" fill="#ffc052" stroke="#0b1520" strokeWidth="1.5"><path d="M-3-7H7l9 7-9 7H-3Z"/><path d="M6-7V7"/></g>
      <g fill="none" stroke="#f5bd58" strokeWidth="1.2"><circle cx="613" cy="466" r="21"/><circle cx="613" cy="466" r="31" strokeDasharray="4 5"/><path d="M576 466H650M613 429v74" opacity=".65"/></g>
      <g fill="#e2e9ec" fontFamily="Consolas, monospace" fontSize="12" letterSpacing=".6">
        <path d="M267 82H327l28-28h122" fill="none" stroke="#7196b0"/><text x="355" y="44" fill="#9fc5da">{t("БУРОВАЯ УСТАНОВКА")}</text>
        <path d="M217 296H309l27-28h151" fill="none" stroke="#7196b0"/><circle cx="217" cy="296" r="3" fill="#7fc9f4"/><text x="340" y="259" fill="#9fc5da">{t("НАПРАВЛЕННЫЙ СТВОЛ")}</text>
        <path d="M570 456l-34-41H421" fill="none" stroke="#ffc052"/><text x="421" y="404" fill="#ffc052">{t("ЦЕЛЕВОЙ ПЛАСТ")}</text>
      </g>
      <g fill="#718ca1" fontFamily="Consolas, monospace" fontSize="11">
        <text x="36" y="42">{t("РАЗРЕЗ A—A")}</text><text x="538" y="42">{t("СХЕМА • 01")}</text>
        <text x="35" y="177">0</text><text x="35" y="283">I</text><text x="35" y="360">II</text><text x="35" y="428">III</text><text x="35" y="533">IV</text>
      </g>
      <rect x="22" y="22" width="656" height="546" rx="4" fill="none" stroke="#425e73"/>
      <path d="M22 61V22h39m578 0h39v39m0 468v39h-39M61 568H22v-39" fill="none" stroke="#8ca6b8" strokeWidth="1.6"/>
    </svg>
  </div>;
}

export function MainMenu(p: MenuProps) {
  const menu = [
    { icon: Play, label: t("Быстрая демонстрация"), detail: t("Попробовать построить скважину без сохранения"), action: p.onDemo, primary: true, disabled: !p.initialized },
    { icon: Clock3, label: t("Продолжить игру"), detail: p.save ? (p.save.completed ? t("Посмотреть итог скважины") : t("Вернуться к сохранённой скважине")) : p.initialized ? t("Нет доступного сохранения") : t("Проверка сохранения…"), action: p.onContinue, disabled: !p.initialized || !p.save },
    { icon: FilePlus2, label: t("Новая скважина"), detail: t("Выбрать месторождение и проект"), action: p.onNew, disabled: !p.initialized },
    { icon: BookOpen, label: t("Справка"), action: p.onHelp },
    { icon: Settings2, label: t("Настройки"), action: p.onSettings },
    { icon: CircleHelp, label: t("Об игре"), action: p.onAbout },
  ];
  return <main className="dm-menu">
    <header className="dm-menu-top"><div className="dm-menu-signature"><BrandMark/><div><b>DRILLING MAESTRO</b><small>{t("НЕЗАВИСИМЫЙ ИНЖЕНЕРНЫЙ СИМУЛЯТОР")}</small></div></div><div className="dm-menu-edition"><span/>{t(" ВЕРСИЯ ")}{tx(version)} <i/> {tx(window.desktopAPI?.isDesktop ? t("НАСТОЛЬНАЯ") : t("ВЕБ-ВЕРСИЯ"))} <LanguageSelect language={p.language} onLanguage={p.onLanguage}/></div></header>
    <div className="dm-menu-content">
      <section className="dm-menu-console">
        <div className="dm-menu-intro"><div className="dm-menu-kicker">{t("СИМУЛЯТОР СТРОИТЕЛЬСТВА СКВАЖИН")}</div><h1>{t("Маэстро")}<br/><span>{t("бурения")}</span></h1><p>{t("Спроектируйте путь к пласту. Управляйте бурением и принимайте решения, от которых зависит результат.")}</p></div>
        <nav aria-label={t("Главное меню")} className="dm-menu-actions">
          {tx(menu.map(({icon: Icon, label, detail, action, primary, disabled}) => <button key={label} onClick={action} disabled={p.busy || disabled} className={primary ? 'dm-menu-action dm-menu-primary' : 'dm-menu-action'}><Icon size={20} aria-hidden="true"/><span><b>{tx(label)}</b>{tx(detail && <small>{tx(detail)}</small>)}</span>{tx(primary ? <ArrowRight size={21}/> : <ChevronRight size={17}/>)}</button>))}
        </nav>
      </section>
      <section className="dm-menu-visual" aria-label={t("Презентация симулятора")}>
        <Blueprint/>
        <div className="dm-menu-save" role="status">
          <div><span className={'dm-menu-save-dot'+(p.save?' is-ready':'')}/><b>{tx(!p.initialized?t("Проверяем сохранение"):p.save?t("Доступная сохраненная игра"):t("Новая сессия"))}</b>{tx(p.save && <small>{tx(p.save.completed?t("Завершена"):p.save.recovered?t("Резервная копия"):t("Готово к продолжению"))}</small>)}</div>
          {tx(p.save ? <><p>{tx(p.save.name)} · {tx(p.save.wellNumber)}</p><small>{tx(p.save.md.toLocaleString(numberLocale(),{minimumFractionDigits:1,maximumFractionDigits:1}))}{t(" м MD · ")}{tx(p.save.completed?t("результат зафиксирован"):t("продолжение на паузе"))}</small></> : <p>{tx(p.initialized?t("Выберите проект или начните быструю демонстрацию."):t("Загрузка данных…"))}</p>)}
          {tx(p.status && <small className="dm-menu-save-status">{tx(p.status)}</small>)}
        </div>
      </section>
    </div>
  </main>;
}

export function MenuDialog({ title, children, onClose }: React.PropsWithChildren<{title:string;onClose:()=>void}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const node=dialog.current; node?.showModal(); return()=>{node?.close();}; }, []);
  return <dialog ref={dialog} className="dm-modal dm-menu-dialog" aria-label={tx(title)} onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="dm-modal-header"><h2>{tx(title)}</h2><button aria-label={tx(t("Закрыть ")+title.toLowerCase())} onClick={onClose}><X size={18}/></button></div>
    {tx(children)}
  </dialog>;
}

export function SettingsDialog({preferences,onGraphics,onLanguage,onClose}: {preferences:GamePreferences;onGraphics:(quality:GraphicsQuality)=>void;onLanguage:(language:Language)=>void;onClose:()=>void}) {
  const [full,setFull]=React.useState(!!document.fullscreenElement);
  const [message,setMessage]=React.useState('');
  useEffect(()=>{const change=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',change);return()=>document.removeEventListener('fullscreenchange',change);},[]);
  async function fullscreen() {
    try {
      if(window.desktopAPI?.isDesktop){window.desktopAPI.toggleFullscreen();setMessage(t("Отправлен запрос на переключение полноэкранного режима."));}
      else if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setMessage(t("Браузер не позволил изменить полноэкранный режим.")); }
  }
  return <MenuDialog title={t("Настройки")} onClose={onClose}><div className="dm-menu-dialog-body">
    <label className="dm-settings-label"><span>{t("Язык игры")}</span><LanguageSelect language={preferences.language} onLanguage={onLanguage}/></label>
    <label className="dm-settings-label"><span>{t("Детализация графики")}<small>{t("Применяется к геологическому разрезу и анимации.")}</small></span><select value={preferences.graphics} onChange={e=>onGraphics(e.target.value as GraphicsQuality)} aria-label={t("Детализация графики")}><option value="DETAILED">{t("Детально")}</option><option value="ECONOMY">{t("Экономно")}</option></select></label>
    <div className="dm-settings-label"><span>{t("Полноэкранный режим")}<small>{t("Разворачивает игровой экран. ")}{tx(window.desktopAPI?.isDesktop?t("Также доступна клавиша F11."):'')}</small></span><button className="dm-secondary" onClick={()=>void fullscreen()}>{tx(full?<Minimize size={16}/>:<Maximize size={16}/>)} {tx(window.desktopAPI?.isDesktop?t("Переключить"):full?t("Выйти"):t("Развернуть"))}</button></div>
    {tx(!GAME_FEATURES.audio && <div className="dm-settings-label"><span>{t("Звук")}<small>{t("Звуковое оформление пока отключено в текущей версии.")}</small></span><small>{t("Недоступно")}</small></div>)}
    {tx(message&&<p role="status">{tx(message)}</p>)}
    <p className="dm-settings-note">{t("Настройки графики сохраняются отдельно от скважины. Не влияют на расчёты симуляции.")}</p>
  </div><footer className="dm-modal-footer"><button className="dm-primary" onClick={onClose}>{t("Готово")}</button></footer></MenuDialog>;
}

export function AboutDialog({onClose}:{onClose:()=>void}) {
  return <MenuDialog title={t("Об игре")} onClose={onClose}><div className="dm-menu-dialog-body dm-about">
    <div className="dm-about-brand"><BrandMark/><div><h3>Drilling Maestro</h3><p>{t("Маэстро бурения · версия ")}{tx(version)}</p></div></div>
    <p>{t("Инженерно-игровой 2D-симулятор строительства нефтегазовых скважин. Управляйте траекторией, режимом бурения, оборудованием и бюджетом, реагируйте на осложнения и оценивайте результат.")}</p>
    <p><b>{t("Проекты:")}</b>{t(" шесть месторождений, эксплуатационные и разведочные скважины с различными профилями и геологическими условиями.")}</p>
  </div><footer className="dm-modal-footer"><button className="dm-primary" onClick={onClose}>{t("Закрыть")}</button></footer></MenuDialog>;
}

export function ReplaceWellDialog({title, wellName, unreadable=false, onClose, onConfirm, busy=false}:{title:string;wellName?:string;unreadable?:boolean;onClose:()=>void;onConfirm:()=>void;busy?:boolean}) {
  return <MenuDialog title={tx(title)} onClose={onClose}><div className="dm-menu-dialog-body">
    {tx(unreadable?<p>{t("Не удалось прочитать прежнее сохранение. Если продолжить, новая скважина заменит основной файл.")}</p>:<p>{t("В основном сохранении находится ")}<b>{tx(wellName)}</b>{t(". Новая попытка заменит его; продолжить предыдущую из главного меню не получится.")}</p>)}
    <p>{tx(unreadable?t("Отмена оставит исходные данные без изменений."):t("Отмена оставит текущую скважину и её сохранение без изменений."))}</p>
  </div><footer className="dm-modal-footer dm-menu-confirm"><button autoFocus className="dm-secondary" disabled={busy} onClick={onClose}>{t("Отмена")}</button><button className="dm-primary" disabled={busy} onClick={onConfirm}>{tx(busy?t("Сохранение…"):t("Заменить сохранение"))}</button></footer></MenuDialog>;
}

