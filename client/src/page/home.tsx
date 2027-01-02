import {
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type MouseEvent as ReactMouseEvent,
    type ReactNode,
} from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { client } from "../main";
import { siteName } from "../utils/constants";
import { LanguageSwitch, SearchButton, ThemeSwitch } from "../components/header";
import { ClientConfigContext } from "../state/config";

const CATALOG_LIMIT = 6;

interface CatalogFeed {
    id: number;
    title: string | null;
    summary?: string;
    cover?: string;
    avatar?: string;
    hashtags?: { id: number; name: string }[];
    createdAt: Date | string;
    updatedAt?: Date | string;
}

interface TagItem {
    id: number;
    name: string;
    feeds: number;
}

interface MomentItem {
    id: number;
    content: string;
    createdAt: Date | string;
}

function formatShortDate(d?: Date | string): string {
    if (!d) return "";
    const date = new Date(d);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

const NAV_LINKS = [
    { href: "/blog", key: "article.title" },
    { href: "/timeline", key: "timeline" },
    { href: "/hashtags", key: "hashtags" },
    { href: "/tools", key: "tools" },
    { href: "/about", key: "about.title" },
];

function HomeSkeleton({ lines = 3 }: { lines?: number }) {
    return (
        <div className="space-y-4" aria-hidden="true">
            {Array.from({ length: lines }).map((_, i) => (
                <div key={i} className="h-4 animate-pulse rounded bg-[var(--border)]/60" style={{ width: `${90 - i * 14}%` }} />
            ))}
        </div>
    );
}

/** 数字滚动：挂载后从 0 缓动到目标值 */
function CountUp({ value }: { value: number }) {
    const [display, setDisplay] = useState(0);
    useEffect(() => {
        if (value <= 0) {
            setDisplay(value);
            return;
        }
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
            setDisplay(value);
            return;
        }
        let raf = 0;
        const start = performance.now();
        const duration = 900;
        const tick = (now: number) => {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            setDisplay(Math.round(eased * value));
            if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [value]);
    return <>{display}</>;
}

/** 实时本地时间（UTC+8），等宽数字 */
function LiveClock() {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(id);
    }, []);
    const time = useMemo(
        () => new Intl.DateTimeFormat("zh-CN", {
            timeZone: "Asia/Shanghai",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
        }).format(now),
        [now]
    );
    return (
        <span className="font-mono text-[0.625rem] tabular-nums uppercase tracking-[0.14em] text-[var(--text-faint)]">
            UTC+8 <span className="text-[var(--text-muted)]">{time}</span>
        </span>
    );
}

/** 首页氛围层：缓慢飘落的花瓣（Canvas），自动规避减弱动效偏好 */
function AmbientPetals() {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const canvas = ref.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        let w = window.innerWidth;
        let h = window.innerHeight;
        const resize = () => {
            w = window.innerWidth;
            h = window.innerHeight;
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            canvas.style.width = `${w}px`;
            canvas.style.height = `${h}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        window.addEventListener("resize", resize);

        const palette = ["216,138,154", "232,183,194", "168,73,95"];
        const rand = (a: number, b: number) => a + Math.random() * (b - a);
        type Petal = {
            x: number; y: number; size: number; speed: number; sway: number;
            phase: number; rot: number; vr: number; alpha: number; color: string;
        };
        const makePetal = (initial: boolean): Petal => ({
            x: rand(-20, w + 20),
            y: initial ? rand(-h, h) : rand(-60, -10),
            size: rand(3.5, 8),
            speed: rand(0.012, 0.034),
            sway: rand(0.0004, 0.0011),
            phase: rand(0, Math.PI * 2),
            rot: rand(0, Math.PI * 2),
            vr: rand(-0.0009, 0.0009),
            alpha: rand(0.10, 0.26),
            color: palette[Math.floor(rand(0, palette.length))],
        });
        const count = Math.max(6, Math.min(26, Math.round(w / 62)));
        const petals: Petal[] = Array.from({ length: count }, () => makePetal(true));

        let raf = 0;
        let last = performance.now();
        const draw = (t: number) => {
            const dt = Math.min(48, t - last);
            last = t;
            ctx.clearRect(0, 0, w, h);
            for (const p of petals) {
                p.y += p.speed * dt;
                p.x += Math.sin(t * p.sway + p.phase) * 0.35;
                p.rot += p.vr * dt;
                if (p.y > h + 30) Object.assign(p, makePetal(false));
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.globalAlpha = p.alpha;
                ctx.fillStyle = `rgb(${p.color})`;
                ctx.beginPath();
                ctx.moveTo(0, -p.size);
                ctx.bezierCurveTo(p.size, -p.size * 0.55, p.size * 0.85, p.size * 0.65, 0, p.size);
                ctx.bezierCurveTo(-p.size * 0.85, p.size * 0.65, -p.size, -p.size * 0.55, 0, -p.size);
                ctx.fill();
                ctx.restore();
            }
        };
        const loop = (t: number) => {
            raf = requestAnimationFrame(loop);
            if (document.hidden) {
                last = t;
                return;
            }
            draw(t);
        };
        raf = requestAnimationFrame(loop);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener("resize", resize);
        };
    }, []);
    return <canvas ref={ref} aria-hidden="true" className="home-petals" />;
}

function useReveal<T extends HTMLElement = HTMLDivElement>(delay = 0) {
    const ref = useRef<T>(null);
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
            setVisible(true);
            return;
        }
        const io = new IntersectionObserver((entries) => {
            if (entries.some((en) => en.isIntersecting)) {
                setVisible(true);
                io.disconnect();
            }
        }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
        io.observe(el);
        return () => io.disconnect();
    }, []);
    return {
        ref,
        className: `reveal${visible ? " is-visible" : ""}`,
        style: { "--reveal-delay": `${delay}ms` } as CSSProperties,
    };
}

function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
    const r = useReveal<HTMLDivElement>(delay);
    return (
        <div ref={r.ref} className={`${r.className}${className ? " " + className : ""}`} style={r.style}>
            {children}
        </div>
    );
}

export function HomePage() {
    const { t } = useTranslation();
    const config = useContext(ClientConfigContext);
    const rssEnabled = !!config.get<boolean>("rss");

    // 站点身份与最新一文
    const [featured, setFeatured] = useState<CatalogFeed | null>(null);
    const [totalArticles, setTotalArticles] = useState(0);
    const [featuredLoading, setFeaturedLoading] = useState(true);

    // 阅读目录（分页）
    const [page, setPage] = useState(1);
    const [catalog, setCatalog] = useState<CatalogFeed[]>([]);
    const [totalPages, setTotalPages] = useState(1);
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [catalogError, setCatalogError] = useState(false);

    // 侧栏发现内容
    const [tags, setTags] = useState<TagItem[]>([]);
    const [moments, setMoments] = useState<MomentItem[]>([]);

    const [reloadTick, setReloadTick] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    // 悬停预览 & 视差
    const [canHover, setCanHover] = useState(false);
    const [previewItem, setPreviewItem] = useState<{ feed: CatalogFeed; num: string } | null>(null);
    const [previewVisible, setPreviewVisible] = useState(false);
    const previewRef = useRef<HTMLDivElement>(null);
    const previewState = useRef({ x: 0, y: 0, tx: 0, ty: 0, vx: 0, raf: 0, active: false });
    const heroRef = useRef<HTMLElement>(null);
    const heroRaf = useRef(0);
    const featuredFrameRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
        const rm = window.matchMedia("(prefers-reduced-motion: reduce)");
        const update = () => setCanHover(mq.matches && !rm.matches);
        update();
        mq.addEventListener?.("change", update);
        rm.addEventListener?.("change", update);
        return () => {
            mq.removeEventListener?.("change", update);
            rm.removeEventListener?.("change", update);
        };
    }, []);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    useEffect(() => {
        let cancelled = false;
        setFeaturedLoading(true);
        client.feed.index.get({
            query: { page: 1, limit: 1, type: "normal" },
        }).then(({ data }) => {
            if (cancelled || !data || typeof data === "string") return;
            setFeatured((data.data?.[0] as CatalogFeed) ?? null);
            setTotalArticles(data.size ?? 0);
        }).catch(() => {
            // 精选失败不影响目录展示
        }).finally(() => {
            if (!cancelled) setFeaturedLoading(false);
        });
        return () => { cancelled = true; };
    }, [reloadTick]);

    useEffect(() => {
        let cancelled = false;
        setCatalogLoading(true);
        setCatalogError(false);
        client.feed.index.get({
            query: { page, limit: CATALOG_LIMIT, type: "normal" },
        }).then(({ data }) => {
            if (cancelled) return;
            if (!data || typeof data === "string") {
                setCatalogError(true);
                return;
            }
            setCatalog((data.data ?? []) as CatalogFeed[]);
            const size = data.size ?? 0;
            setTotalArticles(size);
            setTotalPages(Math.max(1, Math.ceil(size / CATALOG_LIMIT)));
        }).catch(() => {
            if (!cancelled) setCatalogError(true);
        }).finally(() => {
            if (!cancelled) setCatalogLoading(false);
        });
        return () => { cancelled = true; };
    }, [page, reloadTick]);

    useEffect(() => {
        let cancelled = false;
        client.tag.index.get().then(({ data }) => {
            if (cancelled || !data || typeof data === "string") return;
            const list = (data as TagItem[])
                .filter((tag) => tag.feeds > 0)
                .sort((a, b) => b.feeds - a.feeds);
            setTags(list);
        }).catch(() => {});
        client.moments.index.get({ query: { page: 1, limit: 3 } }).then(({ data }) => {
            if (cancelled || !data || typeof data === "string") return;
            setMoments(((data as { data?: MomentItem[] }).data ?? []).slice(0, 3));
        }).catch(() => {});
        return () => { cancelled = true; };
    }, [reloadTick]);

    // 分页切换时隐藏悬停预览
    useEffect(() => {
        previewState.current.active = false;
        setPreviewVisible(false);
    }, [page]);

    useEffect(() => () => {
        if (previewState.current.raf) cancelAnimationFrame(previewState.current.raf);
        if (heroRaf.current) cancelAnimationFrame(heroRaf.current);
    }, []);

    const topTags = useMemo(() => tags.slice(0, 10), [tags]);
    // 第 1 页的第一篇是「最新一文」，目录里不重复；后续页从第 7 篇开始编号
    const listItems = page === 1 ? catalog.slice(1) : catalog;
    const startNumber = page === 1 ? 2 : (page - 1) * CATALOG_LIMIT + 1;
    const latestDate = formatShortDate(featured?.updatedAt || featured?.createdAt || catalog[0]?.createdAt);
    const featuredCover = featured?.cover || featured?.avatar;
    const seoTitle = process.env.DESCRIPTION
        ? (process.env.NAME && !process.env.DESCRIPTION.startsWith(process.env.NAME)
            ? `${process.env.NAME} - ${process.env.DESCRIPTION}`
            : process.env.DESCRIPTION)
        : siteName;
    const seoDescription = `${process.env.DESCRIPTION || siteName} ${t("home.direction")}`;
    const canonical = typeof document !== "undefined" ? `${document.location.origin}/` : undefined;

    const marqueeItems = useMemo(() => {
        const base = ["PERSONAL INDEX", "NOTE & ESSAY", "SLOW READING", "EVERLIGHT REBORN", "GODOT", "TOOLS"];
        const tagWords = tags.slice(0, 8).map((tag) => `#${tag.name}`);
        return [...base, ...tagWords];
    }, [tags]);

    const handleHeroMove = (e: ReactMouseEvent<HTMLElement>) => {
        if (!canHover) return;
        const el = heroRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        if (heroRaf.current) return;
        heroRaf.current = requestAnimationFrame(() => {
            heroRaf.current = 0;
            el.style.setProperty("--sx", `${px}px`);
            el.style.setProperty("--sy", `${py}px`);
            el.style.setProperty("--mx", ((px / rect.width) - 0.5).toFixed(3));
            el.style.setProperty("--my", ((py / rect.height) - 0.5).toFixed(3));
        });
    };
    const handleHeroLeave = () => {
        const el = heroRef.current;
        if (!el) return;
        el.style.setProperty("--mx", "0");
        el.style.setProperty("--my", "0");
    };

    const handleFrameMove = (e: ReactMouseEvent<HTMLDivElement>) => {
        if (!canHover) return;
        const el = featuredFrameRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        el.style.setProperty("--rx", ((0.5 - py) * 6).toFixed(2) + "deg");
        el.style.setProperty("--ry", ((px - 0.5) * 8).toFixed(2) + "deg");
        el.style.setProperty("--px", `${(px * 100).toFixed(1)}%`);
        el.style.setProperty("--py", `${(py * 100).toFixed(1)}%`);
    };
    const handleFrameLeave = () => {
        const el = featuredFrameRef.current;
        if (!el) return;
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
    };

    const runPreviewLoop = () => {
        const st = previewState.current;
        if (st.raf) return;
        const tick = () => {
            const el = previewRef.current;
            if (!el || !st.active) {
                st.raf = 0;
                return;
            }
            const dx = st.tx - st.x;
            const dy = st.ty - st.y;
            st.x += dx * 0.16;
            st.y += dy * 0.16;
            st.vx = st.vx * 0.85 + dx * 0.15;
            const rot = Math.max(-6, Math.min(6, st.vx * 0.4));
            el.style.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
            st.raf = requestAnimationFrame(tick);
        };
        st.raf = requestAnimationFrame(tick);
    };

    const placePreview = (clientX: number, clientY: number) => {
        const st = previewState.current;
        const w = 248;
        const h = 230;
        let x = clientX + 26;
        let y = clientY - h * 0.45;
        if (typeof window !== "undefined") {
            if (x + w > window.innerWidth - 16) x = clientX - w - 26;
            if (y < 12) y = 12;
            if (y + h > window.innerHeight - 12) y = window.innerHeight - h - 12;
        }
        st.tx = x;
        st.ty = y;
    };

    const onRowEnter = (e: ReactMouseEvent<HTMLLIElement>, feed: CatalogFeed, num: string) => {
        if (!canHover) return;
        const st = previewState.current;
        placePreview(e.clientX, e.clientY);
        st.x = st.tx;
        st.y = st.ty;
        st.active = true;
        setPreviewItem({ feed, num });
        setPreviewVisible(true);
        runPreviewLoop();
    };
    const onRowMove = (e: ReactMouseEvent<HTMLLIElement>, feed: CatalogFeed, num: string) => {
        if (!canHover) return;
        placePreview(e.clientX, e.clientY);
        setPreviewItem((prev) => (prev?.feed.id === feed.id ? prev : { feed, num }));
    };
    const onRowLeave = () => {
        previewState.current.active = false;
        setPreviewVisible(false);
    };

    return (
        <>
            <Helmet>
                <title>{seoTitle}</title>
                <meta name="description" content={seoDescription} />
                <link rel="canonical" href={canonical || "/"} />
                <meta property="og:site_name" content={siteName} />
                <meta property="og:title" content={seoTitle} />
                <meta property="og:description" content={seoDescription} />
                <meta property="og:image" content={process.env.AVATAR} />
                <meta property="og:type" content="website" />
                <meta property="og:url" content={canonical || document.URL} />
                <script type="application/ld+json">{JSON.stringify({
                    "@context": "https://schema.org",
                    "@type": "WebSite",
                    name: process.env.NAME || siteName,
                    description: seoDescription,
                    url: canonical,
                    publisher: {
                        "@type": "Person",
                        name: process.env.NAME || siteName,
                        image: process.env.AVATAR,
                    },
                })}</script>
            </Helmet>

            {/* 氛围层：流动光晕 + 飘落花瓣 */}
            <div className="home-aurora" aria-hidden="true">
                <span className="orb-a" />
                <span className="orb-b" />
                <span className="orb-c" />
            </div>
            <AmbientPetals />

            {/* 竖排侧栏细注（≥1536px） */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 left-0 right-0 z-0 hidden 2xl:block">
                <span className="vertical-rail absolute left-6 top-1/2 -translate-y-1/2">三のまにまに — 記録</span>
                <span className="vertical-rail absolute right-6 top-1/2 -translate-y-1/2">SLOW READING · 2026—2027</span>
            </div>

            <div className="relative z-10 flex min-h-screen w-full flex-col">
                {/* ---- 首页轻导航 ---- */}
                <header className={`sticky top-0 z-30 border-b border-paper-border bg-[var(--header-bg)] backdrop-blur-md transition-shadow duration-300 ${scrolled ? "home-header-scrolled" : ""}`}>
                    <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
                        <Link href="/" aria-label={process.env.NAME || siteName} className="flex min-w-0 items-center gap-2.5">
                            {process.env.AVATAR && (
                                <img src={process.env.AVATAR} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                            )}
                            <span className="truncate font-serif text-base font-medium text-[var(--text-main)]">
                                {process.env.NAME || siteName}
                            </span>
                            <span className="hidden font-mono text-[0.625rem] uppercase tracking-[0.14em] text-[var(--text-faint)] sm:inline">
                                / index
                            </span>
                        </Link>

                        <nav aria-label={t("menu")} className="hidden items-center gap-0.5 text-sm md:flex">
                            {NAV_LINKS.map((item) => (
                                <Link key={item.href} href={item.href}
                                    className="nav-link rounded-md px-3 py-1.5 text-[var(--text-nav)] transition-colors hover:text-[var(--text-main)]">
                                    {t(item.key)}
                                </Link>
                            ))}
                        </nav>

                        <div className="flex shrink-0 items-center gap-2">
                            <SearchButton hotkey />
                            <LanguageSwitch />
                            <ThemeSwitch />
                            {rssEnabled && (
                                <a href="/sub/rss.xml" title="RSS" aria-label="RSS"
                                    className="flex aspect-[1] items-center justify-center rounded-full border px-2 text-[var(--text-main)] dark:border-neutral-600 bg-button">
                                    <i className="ri-rss-line"></i>
                                </a>
                            )}
                            <button type="button" onClick={() => setMenuOpen((v) => !v)}
                                aria-label={t("menu")} aria-expanded={menuOpen} title={t("menu")}
                                className="flex h-8 w-8 items-center justify-center rounded-full border bg-white/70 backdrop-blur-md transition-colors hover:bg-zinc-100 dark:border-neutral-600 dark:bg-neutral-800/70 dark:hover:bg-neutral-700 md:hidden">
                                <i className={menuOpen ? "ri-close-line" : "ri-menu-line"}></i>
                            </button>
                        </div>
                    </div>
                    {menuOpen && (
                        <nav aria-label={t("menu")} className="border-t border-paper-border px-5 pb-3 pt-2 md:hidden">
                            <div className="flex flex-col">
                                {NAV_LINKS.map((item) => (
                                    <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}
                                        className="border-b border-paper-border py-3 text-sm text-[var(--text-body)] transition-colors hover:text-[var(--primary-ink)] last:border-b-0">
                                        {t(item.key)}
                                    </Link>
                                ))}
                            </div>
                        </nav>
                    )}
                </header>

                <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14 lg:px-12">
                    {/* ---- Hero：身份 + 最新一文 ---- */}
                    <section ref={heroRef}
                        onMouseMove={handleHeroMove} onMouseLeave={handleHeroLeave}
                        className="relative grid grid-cols-1 gap-10 border-b border-paper-border pb-12 lg:grid-cols-[0.88fr_1.12fr] lg:gap-14 lg:pb-14">
                        <div className="home-spotlight" aria-hidden="true" />
                        <div className="hero-item relative flex flex-col justify-between lg:border-r lg:border-paper-border lg:pr-10"
                            style={{ "--d": "0ms" } as CSSProperties}>
                            <div>
                                <div className="mb-8 flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <p className="text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                            {t("home.kicker")}
                                        </p>
                                        <span className="hanko" aria-hidden="true">記</span>
                                    </div>
                                    <span className="hidden sm:block"><LiveClock /></span>
                                </div>
                                <div className="flex items-center gap-4">
                                    {process.env.AVATAR && (
                                        <img src={process.env.AVATAR} alt="" className="h-14 w-14 shrink-0 border border-paper-border object-cover transition-transform duration-500 hover:rotate-[-3deg] hover:scale-105" />
                                    )}
                                    <h1 className="-ml-[0.028em] font-serif text-[clamp(2.3rem,4.4vw,4.1rem)] font-medium leading-[1.06] tracking-[-0.04em] text-[var(--text-main)]">
                                        {process.env.NAME || siteName}
                                    </h1>
                                </div>
                                {process.env.DESCRIPTION && (
                                    <p className="mt-7 max-w-sm text-[1.0625rem] leading-[1.75] text-[var(--text-body)]">
                                        {process.env.DESCRIPTION}
                                    </p>
                                )}
                                <p className="mt-5 max-w-sm border-l-2 border-[var(--primary)] pl-4 text-sm leading-6 text-[var(--text-muted)]">
                                    {t("home.direction")}
                                </p>
                            </div>

                            <dl className="mt-10 flex flex-wrap gap-x-8 gap-y-3 border-t border-paper-border pt-5 font-mono text-[0.6875rem] tabular-nums text-[var(--text-muted)]">
                                <div className="flex items-baseline gap-2">
                                    <dt className="uppercase tracking-[0.1em] text-[var(--text-faint)]">{t("home.stat_articles_label")}</dt>
                                    <dd className="text-[var(--text-main)]"><CountUp value={totalArticles} /></dd>
                                </div>
                                <div className="flex items-baseline gap-2">
                                    <dt className="uppercase tracking-[0.1em] text-[var(--text-faint)]">{t("home.stat_tags_label")}</dt>
                                    <dd className="text-[var(--text-main)]"><CountUp value={tags.length} /></dd>
                                </div>
                                <div className="flex items-baseline gap-2">
                                    <dt className="uppercase tracking-[0.1em] text-[var(--text-faint)]">{t("home.stat_updated_label")}</dt>
                                    <dd className="text-[var(--text-main)]">{latestDate || "—"}</dd>
                                </div>
                            </dl>
                        </div>

                        <div className="hero-item flex flex-col justify-center" style={{ "--d": "140ms" } as CSSProperties}>
                            <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-[var(--text-faint)]">
                                <span className="flex items-center gap-2 text-[var(--primary-ink)]">
                                    <span className="live-dot" aria-hidden="true" />
                                    {t("home.latest_kicker")}
                                </span>
                                <span>{featured ? formatShortDate(featured.createdAt) : ""}</span>
                            </div>
                            {featuredLoading && !featured ? (
                                <HomeSkeleton lines={4} />
                            ) : featured ? (
                                <article className="group relative">
                                    {featuredCover && (
                                        <div ref={featuredFrameRef} className="featured-frame featured-tilt relative mb-7"
                                            onMouseMove={handleFrameMove} onMouseLeave={handleFrameLeave}>
                                            <Link href={`/feed/${featured.id}`} className="relative block overflow-hidden rounded-lg border border-paper-border bg-[var(--primary-light)]/15">
                                                <div className="featured-parallax" style={{ transform: "translate3d(calc(var(--mx, 0) * 10px), calc(var(--my, 0) * 8px), 0) scale(1.02)" }}>
                                                    <img src={featuredCover} alt={featured.title ?? ""} loading="eager"
                                                        className="aspect-[16/9] w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.035]" />
                                                </div>
                                                <span className="featured-shine" aria-hidden="true" />
                                            </Link>
                                            <span className="pointer-events-none absolute -bottom-5 -right-2 flex h-16 w-16 items-center justify-center rounded-full border border-paper-border bg-[var(--bg-card)] shadow-[var(--shadow)] sm:h-20 sm:w-20" aria-hidden="true">
                                                <svg viewBox="0 0 100 100" className="spin-slow absolute inset-0 h-full w-full">
                                                    <defs>
                                                        <path id="featured-ring" d="M 50,50 m -37,0 a 37,37 0 1,1 74,0 a 37,37 0 1,1 -74,0" />
                                                    </defs>
                                                    <text className="fill-[var(--text-muted)] font-mono" style={{ fontSize: "7.2px", letterSpacing: "0.16em" }}>
                                                        <textPath href="#featured-ring">READ THE LATEST · READ THE LATEST · </textPath>
                                                    </text>
                                                </svg>
                                                <i className="ri-arrow-right-up-line text-lg text-[var(--primary-ink)]" />
                                            </span>
                                        </div>
                                    )}
                                    <h2 className="font-serif text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-[var(--text-main)] sm:text-[2rem]">
                                        <Link href={`/feed/${featured.id}`} className="transition-colors group-hover:text-[var(--primary-ink)]">
                                            {featured.title ?? "Untitled"}
                                        </Link>
                                    </h2>
                                    {featured.summary && (
                                        <p className="mt-4 line-clamp-3 text-[0.95rem] leading-[1.8] text-[var(--text-body)]">
                                            {featured.summary}
                                        </p>
                                    )}
                                    {featured.hashtags && featured.hashtags.length > 0 && (
                                        <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1">
                                            {featured.hashtags.map((h) => (
                                                <Link key={h.id} href={`/hashtag/${encodeURIComponent(h.name)}`}
                                                    className="text-xs font-medium text-[var(--primary-ink)] transition-all duration-300 hover:-translate-y-0.5 hover:opacity-80">
                                                    <span className="mr-0.5 font-mono opacity-60">#</span>{h.name}
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                    <Link href={`/feed/${featured.id}`}
                                        className="link-underline mt-7 inline-flex items-center gap-2 text-sm font-medium text-[var(--primary-ink)]">
                                        {t("article.read_more")}
                                        <i className="ri-arrow-right-line transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                                    </Link>
                                </article>
                            ) : (
                                <p className="py-6 font-mono text-xs text-[var(--text-faint)]">{t("empty.articles")}</p>
                            )}
                        </div>
                    </section>

                    {/* ---- 主题跑马灯（全屏出血） ---- */}
                    <div className="home-marquee -mx-5 mt-10 select-none sm:-mx-8 lg:-mx-12" aria-hidden="true">
                        <div className="home-marquee-track">
                            {[0, 1].map((group) => (
                                <div key={group} className="home-marquee-group py-3.5 font-mono text-[0.625rem] uppercase tracking-[0.2em] text-[var(--text-muted)]">
                                    {marqueeItems.map((item, i) => (
                                        <span key={`${group}-${i}`} className="flex shrink-0 items-center gap-5 px-5">
                                            <span className="whitespace-nowrap">{item}</span>
                                            <span className="text-[0.55rem] text-[var(--primary)]">✦</span>
                                        </span>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ---- 阅读目录 + 侧栏 ---- */}
                    <section className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-14 lg:pt-14">
                        <Reveal className="min-w-0">
                            <div className="flex items-baseline justify-between border-b border-paper-border pb-4 text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                <span className="flex items-center gap-2">
                                    <span className="font-mono text-[var(--text-faint)]">01</span>
                                    <span className="h-px w-4 bg-[var(--border-strong)]" />
                                    {t("home.index")}
                                </span>
                                <span className="font-mono tabular-nums">{String(page).padStart(2, "0")} / {String(totalPages).padStart(2, "0")}</span>
                            </div>

                            <div className="py-2">
                                {catalogLoading && catalog.length === 0 ? (
                                    <div className="py-8"><HomeSkeleton lines={5} /></div>
                                ) : catalogError ? (
                                    <div className="flex items-center gap-3 py-8 text-sm text-[var(--text-muted)]">
                                        <span>{t("home.error")}</span>
                                        <button type="button" onClick={() => setReloadTick((n) => n + 1)}
                                            className="rounded-full border border-[var(--border-strong)] px-3 py-1 text-xs text-[var(--primary-ink)] transition-colors hover:border-[var(--primary)]">
                                            {t("home.retry")}
                                        </button>
                                    </div>
                                ) : listItems.length === 0 ? (
                                    <p className="py-8 font-mono text-xs text-[var(--text-faint)]">{t("empty.articles")}</p>
                                ) : (
                                    <ol>
                                        {listItems.map((feed, index) => {
                                            const num = String(startNumber + index).padStart(2, "0");
                                            return (
                                                <li key={feed.id}
                                                    className="list-in"
                                                    style={{ "--list-d": `${index * 45}ms` } as CSSProperties}
                                                    onMouseEnter={(e) => onRowEnter(e, feed, num)}
                                                    onMouseMove={(e) => onRowMove(e, feed, num)}
                                                    onMouseLeave={onRowLeave}>
                                                    <Link href={`/feed/${feed.id}`}
                                                        className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-[color:var(--border-strong)] py-4 transition-all duration-300 hover:border-[var(--primary)] hover:bg-[var(--primary-light)]/15">
                                                        <span className="w-5 font-mono text-[0.6875rem] tabular-nums text-[var(--text-faint)] transition-colors group-hover:text-[var(--primary-ink)]">
                                                            {num}
                                                        </span>
                                                        <span className="min-w-0">
                                                            <span className="block truncate text-[0.9375rem] font-medium text-[var(--text-main)] transition-all duration-300 group-hover:translate-x-1 group-hover:text-[var(--primary-ink)]">
                                                                {feed.title ?? "Untitled"}
                                                            </span>
                                                            {feed.summary && (
                                                                <span className="mt-1 hidden truncate text-xs leading-5 text-[var(--text-muted)] sm:block">
                                                                    {feed.summary}
                                                                </span>
                                                            )}
                                                            {feed.hashtags && feed.hashtags.length > 0 && (
                                                                <span className="mt-1.5 hidden flex-wrap gap-x-2.5 gap-y-0.5 sm:flex">
                                                                    {feed.hashtags.slice(0, 3).map((h) => (
                                                                        <span key={h.id} className="font-mono text-[0.625rem] text-[var(--text-faint)]">#{h.name}</span>
                                                                    ))}
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span className="flex shrink-0 items-center gap-2 self-baseline">
                                                            <time className="font-mono text-[0.6875rem] tabular-nums text-[var(--text-faint)]">
                                                                {formatShortDate(feed.createdAt)}
                                                            </time>
                                                            <i className="ri-arrow-right-up-line hidden -translate-x-1 text-sm text-[var(--primary-ink)] opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100 sm:block" aria-hidden="true"></i>
                                                        </span>
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ol>
                                )}

                                {totalPages > 1 && (
                                    <div className="flex items-center justify-between pt-6">
                                        <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}
                                            aria-label={t("previous")}
                                            className="group flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:text-[var(--text-faint)] disabled:hover:text-[var(--text-faint)]">
                                            <i className="ri-arrow-left-line transition-transform group-hover:-translate-x-0.5" /> {t("previous")}
                                        </button>
                                        <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                                            aria-label={t("next")}
                                            className="group flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:text-[var(--text-faint)] disabled:hover:text-[var(--text-faint)]">
                                            {t("next")} <i className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </Reveal>

                        <aside className="flex min-w-0 flex-col gap-10 lg:border-l lg:border-paper-border lg:pl-10">
                            <Reveal>
                                {topTags.length > 0 && (
                                    <section>
                                        <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3">
                                            <h2 className="flex items-center gap-2 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                                <span className="text-[var(--text-faint)]">02</span>
                                                <span className="h-px w-3 bg-[var(--border-strong)]" />
                                                {t("hashtags")}
                                            </h2>
                                            <Link href="/hashtags" className="link-underline text-xs text-[var(--text-muted)] hover:text-[var(--primary-ink)]">
                                                {t("home.topics_more")}
                                            </Link>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {topTags.map((tag) => (
                                                <Link key={tag.id} href={`/hashtag/${encodeURIComponent(tag.name)}`}
                                                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-w px-3 py-1.5 text-xs text-[var(--text-body)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--primary)] hover:text-[var(--primary-ink)] hover:shadow-[var(--shadow)]">
                                                    <span className="font-mono text-[var(--text-faint)]">#</span>{tag.name}
                                                    <span className="font-mono text-[0.625rem] text-[var(--text-faint)]">{tag.feeds}</span>
                                                </Link>
                                            ))}
                                        </div>
                                    </section>
                                )}
                            </Reveal>

                            <Reveal delay={80}>
                                {moments.length > 0 && (
                                    <section>
                                        <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3">
                                            <h2 className="flex items-center gap-2 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                                <span className="text-[var(--text-faint)]">03</span>
                                                <span className="h-px w-3 bg-[var(--border-strong)]" />
                                                {t("moments.title")}
                                            </h2>
                                            <Link href="/moments" className="link-underline text-xs text-[var(--text-muted)] hover:text-[var(--primary-ink)]">
                                                {t("home.moments_more")}
                                            </Link>
                                        </div>
                                        <ul className="space-y-4">
                                            {moments.map((m) => (
                                                <li key={m.id} className="group">
                                                    <time className="font-mono text-[0.625rem] tabular-nums text-[var(--text-faint)]">{formatShortDate(m.createdAt)}</time>
                                                    <p className="mt-1 line-clamp-2 text-sm leading-6 text-[var(--text-body)] transition-colors group-hover:text-[var(--text-main)]">{m.content}</p>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                )}
                            </Reveal>

                            <Reveal delay={140}>
                                <section>
                                    <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3">
                                        <h2 className="flex items-center gap-2 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                            <span className="text-[var(--text-faint)]">04</span>
                                            <span className="h-px w-3 bg-[var(--border-strong)]" />
                                            {t("home.explore")}
                                        </h2>
                                    </div>
                                    <nav aria-label={t("home.explore")} className="flex flex-col">
                                        <Link href="/timeline" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-all duration-300 hover:pl-1 hover:text-[var(--primary-ink)]">
                                            <span className="flex items-center gap-2"><i className="ri-time-line text-[var(--text-faint)]"></i>{t("timeline")}</span>
                                            <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                        </Link>
                                        <Link href="/friends" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-all duration-300 hover:pl-1 hover:text-[var(--primary-ink)]">
                                            <span className="flex items-center gap-2"><i className="ri-links-line text-[var(--text-faint)]"></i>{t("friends.title")}</span>
                                            <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                        </Link>
                                        <Link href="/tools" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-all duration-300 hover:pl-1 hover:text-[var(--primary-ink)]">
                                            <span className="flex items-center gap-2"><i className="ri-tools-line text-[var(--text-faint)]"></i>{t("tools")}</span>
                                            <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                        </Link>
                                        <Link href="/about" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-all duration-300 hover:pl-1 hover:text-[var(--primary-ink)]">
                                            <span className="flex items-center gap-2"><i className="ri-user-line text-[var(--text-faint)]"></i>{t("about.title")}</span>
                                            <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                        </Link>
                                        {rssEnabled && (
                                            <a href="/sub/rss.xml" className="group flex items-center justify-between py-2.5 text-sm text-[var(--text-body)] transition-all duration-300 hover:pl-1 hover:text-[var(--primary-ink)]">
                                                <span className="flex items-center gap-2"><i className="ri-rss-line text-[var(--text-faint)]"></i>RSS</span>
                                                <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                            </a>
                                        )}
                                    </nav>
                                </section>
                            </Reveal>
                        </aside>
                    </section>
                </main>

                {/* ---- 首页页脚 ---- */}
                <footer className="relative z-10 border-t border-paper-border">
                    <Reveal className="mx-auto w-full max-w-6xl">
                        <div className="flex w-full flex-col gap-3 px-5 pb-20 pt-8 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
                            <p className="font-mono text-[0.6875rem]">
                                © {new Date().getFullYear()} {process.env.NAME || siteName} ·{" "}
                                <a className="link-underline transition-colors hover:text-[var(--text-main)]" href="https://github.com/openRin/Rin" target="_blank" rel="noreferrer">
                                    {t("home.credit")}
                                </a>
                            </p>
                            <div className="flex flex-wrap gap-x-4 gap-y-2">
                                {NAV_LINKS.map((item) => (
                                    <Link key={item.href} href={item.href} className="link-underline transition-colors hover:text-[var(--text-main)]">
                                        {t(item.key)}
                                    </Link>
                                ))}
                                {rssEnabled && (
                                    <a href="/sub/rss.xml" className="link-underline transition-colors hover:text-[var(--text-main)]">RSS</a>
                                )}
                            </div>
                        </div>
                    </Reveal>
                </footer>
            </div>

            {/* 目录悬停预览卡 */}
            <div ref={previewRef} aria-hidden="true" className={`cursor-preview${previewVisible ? " is-visible" : ""}`}>
                {previewItem && (
                    <>
                        {(previewItem.feed.cover || previewItem.feed.avatar) && (
                            <img src={previewItem.feed.cover || previewItem.feed.avatar} alt="" loading="lazy" />
                        )}
                        <div className="p-3.5">
                            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-[var(--primary-ink)]">
                                No. {previewItem.num}
                            </p>
                            <p className="mt-1.5 line-clamp-2 font-serif text-[0.95rem] leading-snug text-[var(--text-main)]">
                                {previewItem.feed.title ?? "Untitled"}
                            </p>
                            {!(previewItem.feed.cover || previewItem.feed.avatar) && previewItem.feed.summary && (
                                <p className="mt-2 line-clamp-3 text-xs leading-5 text-[var(--text-muted)]">
                                    {previewItem.feed.summary}
                                </p>
                            )}
                        </div>
                    </>
                )}
            </div>
        </>
    );
}
