import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Wallet,
  Landmark,
  ListChecks,
  ChartPie,
  ChartSpline,
  Cloud,
  ChevronRight,
  ShieldCheck,
  FileDown,
  WifiOff,
  Download,
  ChevronsUpDown,
  PanelLeft,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { monthName } from "./insights/model";
import { AccountMenu } from "./Login";

const links = [
  { hash: "#dashboard", label: "Dashboard", icon: LayoutDashboard },
  { hash: "#blueprint", label: "Blueprint", icon: Wallet },
  { hash: "#accounts", label: "Accounts", icon: Landmark },
  { hash: "#transactions", label: "Transactions", icon: ListChecks },
  { hash: "#portfolio", label: "Portfolio", icon: ChartPie },
  { hash: "#forecast", label: "Forecast", icon: ChartSpline },
  { hash: "#data", label: "Data & sync", icon: Cloud },
];
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}
interface Props {
  page: string;
  status: string;
  month: string;
  sync: string;
  exporting: boolean;
  exportFile: () => void;
}
export default function Shell({
  page,
  status,
  month,
  sync,
  exporting,
  exportFile,
}: Props) {
  const active = links.find((l) => l.hash === page) ?? links[1];
  const [online, setOnline] = useState(navigator.onLine);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const net = () => setOnline(navigator.onLine);
    const prompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", prompt);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      window.removeEventListener("beforeinstallprompt", prompt);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, []);
  useEffect(() => {
    document.title = active.label + " · WealthLedger";
    window.scrollTo(0, 0);
  }, [active]);
  return (
    <>
      <a
        href="#content"
        className="sr-only focus:not-sr-only"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("content")?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className={"rail " + (compact ? "compact" : "")}>
        <div className="brand">
          <img src="./mark.svg" alt="" />
          <strong>WealthLedger</strong>
        </div>
        <div role="navigation" aria-label="Main" className="rail-links">
          <small>Workspace</small>
          {links.map(({ icon: Icon, hash, label }) => (
            <div className={hash === "#data" ? "cloud-link" : "primary-link"} key={hash}>
              {hash === "#data" && <small>Settings</small>}
              <a
                href={hash}
                aria-label={label}
                title={label}
                aria-current={active.hash === hash ? "page" : undefined}
              >
                <Icon size={19} />
                <span>{label}</span>
              </a>
            </div>
          ))}
        </div>
        <div className="rail-foot">
          {install && (
            <button
              title="Install app"
              onClick={async () => {
                await install.prompt();
                setInstall(null);
              }}
            >
              <Download size={18} />
              <span>Install app</span>
            </button>
          )}
          <a href="#data" title="Storage and sync settings">
            <i>
              <ShieldCheck size={18} />
            </i>
            <span>
              Ledger storage<small>{online ? sync : "Offline"}</small>
            </span>
            <ChevronsUpDown size={15} />
          </a>
        </div>
      </aside>
      <header className="appbar">
        <div className="wrap">
          <button
            className="toggle"
            aria-label="Toggle sidebar"
            aria-expanded={!compact}
            onClick={() => setCompact((v) => !v)}
          >
            <PanelLeft size={18} />
          </button>
          <div className="crumb">
            Workspace <ChevronRight size={14} /> <strong>{active.label}</strong>
          </div>
          <div className="handbrand">
            <img src="./mark.svg" alt="" />
            WealthLedger
          </div>
          <span className="storage" role="status">
            {online ? <ShieldCheck size={16} /> : <WifiOff size={16} />}
            {online ? status : "Offline"}
          </span>
          <a
            href="#data"
            className="mobile-cloud"
            aria-label="Data & sync"
            aria-current={page === "#data" ? "page" : undefined}
          >
            <Cloud size={21} />
          </a>
          <Button
            className="export"
            aria-label="Export Excel"
            title={"Export Excel · " + monthName(month)}
            disabled={exporting}
            onClick={exportFile}
          >
            <FileDown />
            <span>{exporting ? "Preparing…" : "Export Excel"}</span>
          </Button>
          <AccountMenu />
        </div>
      </header>
    </>
  );
}
