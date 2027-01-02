import { useContext, useEffect, useMemo, useState } from "react";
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
                <div key={i} className="h-4 rounded bg-[var(--border)]/60 animate-pulse" style={{ width: `${90 - i * 14}%` }} />
            ))}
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

    const topTags = useMemo(() => tags.slice(0, 10), [tags]);
    // 第 1 页的第一篇是「最新一文」，目录里不重复；后续页从第 7 篇开始编号
    const listItems = page === 1 ? catalog.slice(1) : catalog;
    const startNumber = page === 1 ? 2 : (page - 1) * CATALOG_LIMIT + 1;
    const latestDate = formatShortDate(featured?.updatedAt || featured?.createdAt || catalog[0]?.createdAt);
    const featuredCover = featured?.cover || featured?.avatar;
    const seoTitle = process.env.DESCRIPTION || siteName;
    const seoDescription = `${process.env.DESCRIPTION || siteName} ${t("home.direction")}`;
    const canonical = typeof document !== "undefined" ? `${document.location.origin}/` : undefined;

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

            <div className="relative z-10 flex min-h-screen w-full flex-col">
                {/* ---- 首页轻导航 ---- */}
                <header className="sticky top-0 z-30 border-b border-paper-border bg-[var(--header-bg)] backdrop-blur-md">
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

                        <nav aria-label={t("menu")} className="hidden items-center gap-1 text-sm md:flex">
                            {NAV_LINKS.map((item) => (
                                <Link key={item.href} href={item.href}
                                    className="rounded-md px-3 py-1.5 text-[var(--text-nav)] transition-colors hover:bg-[var(--primary-light)]/35 hover:text-[var(--text-main)]">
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
                                        className="border-b border-paper-border py-3 text-sm text-[var(--text-body)] transition-colors last:border-b-0 hover:text-[var(--primary-ink)]">
                                        {t(item.key)}
                                    </Link>
                                ))}
                            </div>
                        </nav>
                    )}
                </header>

                <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14 lg:px-12">
                    {/* ---- Hero：身份 + 最新一文 ---- */}
                    <section className="grid grid-cols-1 gap-10 border-b border-paper-border pb-12 lg:grid-cols-[0.88fr_1.12fr] lg:gap-14 lg:pb-14">
                        <div className="flex flex-col justify-between">
                            <div>
                                <p className="mb-8 text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                    {t("home.kicker")}
                                </p>
                                <div className="flex items-center gap-4">
                                    {process.env.AVATAR && (
                                        <img src={process.env.AVATAR} alt="" className="h-14 w-14 shrink-0 border border-paper-border object-cover" />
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
                                    <dd className="text-[var(--text-main)]">{totalArticles}</dd>
                                </div>
                                <div className="flex items-baseline gap-2">
                                    <dt className="uppercase tracking-[0.1em] text-[var(--text-faint)]">{t("home.stat_tags_label")}</dt>
                                    <dd className="text-[var(--text-main)]">{tags.length}</dd>
                                </div>
                                <div className="flex items-baseline gap-2">
                                    <dt className="uppercase tracking-[0.1em] text-[var(--text-faint)]">{t("home.stat_updated_label")}</dt>
                                    <dd className="text-[var(--text-main)]">{latestDate || "—"}</dd>
                                </div>
                            </dl>
                        </div>

                        <div className="flex flex-col justify-center">
                            <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-[var(--text-faint)]">
                                <span className="text-[var(--primary-ink)]">{t("home.latest_kicker")}</span>
                                <span>{featured ? formatShortDate(featured.createdAt) : ""}</span>
                            </div>
                            {featuredLoading && !featured ? (
                                <HomeSkeleton lines={4} />
                            ) : featured ? (
                                <article className="group">
                                    {featuredCover && (
                                        <Link href={`/feed/${featured.id}`} className="mb-6 block overflow-hidden rounded-lg border border-paper-border bg-[var(--primary-light)]/15">
                                            <img src={featuredCover} alt={featured.title ?? ""} loading="eager"
                                                className="aspect-[16/9] w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.02]" />
                                        </Link>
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
                                                    className="text-xs font-medium text-[var(--primary-ink)] transition-opacity hover:opacity-75">
                                                    <span className="mr-0.5 font-mono opacity-60">#</span>{h.name}
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                    <Link href={`/feed/${featured.id}`}
                                        className="mt-7 inline-flex items-center gap-2 text-sm font-medium text-[var(--primary-ink)]">
                                        {t("article.read_more")}
                                        <i className="ri-arrow-right-line transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                                    </Link>
                                </article>
                            ) : (
                                <p className="py-6 font-mono text-xs text-[var(--text-faint)]">{t("empty.articles")}</p>
                            )}
                        </div>
                    </section>

                    {/* ---- 阅读目录 + 侧栏 ---- */}
                    <section className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-14 lg:pt-14">
                        <div className="min-w-0">
                            <div className="flex items-baseline justify-between border-b border-paper-border pb-4 text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                <span>{t("home.index")}</span>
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
                                        {listItems.map((feed, index) => (
                                            <li key={feed.id}>
                                                <Link href={`/feed/${feed.id}`}
                                                    className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-[color:var(--border-strong)] py-4 transition-colors hover:border-[var(--primary)]">
                                                    <span className="font-mono text-[0.6875rem] tabular-nums text-[var(--text-faint)]">
                                                        {String(startNumber + index).padStart(2, "0")}
                                                    </span>
                                                    <span className="min-w-0">
                                                        <span className="block truncate text-[0.9375rem] font-medium text-[var(--text-main)] transition-colors group-hover:text-[var(--primary-ink)]">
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
                                                    <time className="shrink-0 font-mono text-[0.6875rem] tabular-nums text-[var(--text-faint)]">
                                                        {formatShortDate(feed.createdAt)}
                                                    </time>
                                                </Link>
                                            </li>
                                        ))}
                                    </ol>
                                )}

                                {totalPages > 1 && (
                                    <div className="flex items-center justify-between pt-6">
                                        <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}
                                            aria-label={t("previous")}
                                            className="flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:text-[var(--text-faint)] disabled:hover:text-[var(--text-faint)]">
                                            <i className="ri-arrow-left-line" /> {t("previous")}
                                        </button>
                                        <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                                            aria-label={t("next")}
                                            className="flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:text-[var(--text-faint)] disabled:hover:text-[var(--text-faint)]">
                                            {t("next")} <i className="ri-arrow-right-line" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        <aside className="flex min-w-0 flex-col gap-10 lg:border-l lg:border-paper-border lg:pl-10">
                            {topTags.length > 0 && (
                                <section>
                                    <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3">
                                        <h2 className="font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">{t("hashtags")}</h2>
                                        <Link href="/hashtags" className="text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--primary-ink)]">
                                            {t("home.topics_more")}
                                        </Link>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {topTags.map((tag) => (
                                            <Link key={tag.id} href={`/hashtag/${encodeURIComponent(tag.name)}`}
                                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-w px-3 py-1.5 text-xs text-[var(--text-body)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary-ink)]">
                                                <span className="font-mono text-[var(--text-faint)]">#</span>{tag.name}
                                                <span className="font-mono text-[0.625rem] text-[var(--text-faint)]">{tag.feeds}</span>
                                            </Link>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {moments.length > 0 && (
                                <section>
                                    <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3">
                                        <h2 className="font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">{t("moments.title")}</h2>
                                        <Link href="/moments" className="text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--primary-ink)]">
                                            {t("home.moments_more")}
                                        </Link>
                                    </div>
                                    <ul className="space-y-4">
                                        {moments.map((m) => (
                                            <li key={m.id}>
                                                <time className="font-mono text-[0.625rem] tabular-nums text-[var(--text-faint)]">{formatShortDate(m.createdAt)}</time>
                                                <p className="mt-1 line-clamp-2 text-sm leading-6 text-[var(--text-body)]">{m.content}</p>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            <section>
                                <div className="mb-4 flex items-baseline justify-between border-b border-paper-border pb-3">
                                    <h2 className="font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">{t("home.explore")}</h2>
                                </div>
                                <nav aria-label={t("home.explore")} className="flex flex-col">
                                    <Link href="/timeline" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-colors hover:text-[var(--primary-ink)]">
                                        <span className="flex items-center gap-2"><i className="ri-time-line text-[var(--text-faint)]"></i>{t("timeline")}</span>
                                        <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                    </Link>
                                    <Link href="/friends" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-colors hover:text-[var(--primary-ink)]">
                                        <span className="flex items-center gap-2"><i className="ri-links-line text-[var(--text-faint)]"></i>{t("friends.title")}</span>
                                        <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                    </Link>
                                    <Link href="/tools" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-colors hover:text-[var(--primary-ink)]">
                                        <span className="flex items-center gap-2"><i className="ri-tools-line text-[var(--text-faint)]"></i>{t("tools")}</span>
                                        <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                    </Link>
                                    <Link href="/about" className="group flex items-center justify-between border-b border-paper-border py-2.5 text-sm text-[var(--text-body)] transition-colors hover:text-[var(--primary-ink)]">
                                        <span className="flex items-center gap-2"><i className="ri-user-line text-[var(--text-faint)]"></i>{t("about.title")}</span>
                                        <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                    </Link>
                                    {rssEnabled && (
                                        <a href="/sub/rss.xml" className="group flex items-center justify-between py-2.5 text-sm text-[var(--text-body)] transition-colors hover:text-[var(--primary-ink)]">
                                            <span className="flex items-center gap-2"><i className="ri-rss-line text-[var(--text-faint)]"></i>RSS</span>
                                            <i className="ri-arrow-right-line text-xs text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5"></i>
                                        </a>
                                    )}
                                </nav>
                            </section>
                        </aside>
                    </section>
                </main>

                {/* ---- 首页页脚 ---- */}
                <footer className="border-t border-paper-border">
                    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 pb-20 pt-8 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
                        <p className="font-mono text-[0.6875rem]">
                            © {new Date().getFullYear()} {process.env.NAME || siteName} ·{" "}
                            <a className="transition-colors hover:text-[var(--text-main)]" href="https://github.com/openRin/Rin" target="_blank" rel="noreferrer">
                                {t("home.credit")}
                            </a>
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {NAV_LINKS.map((item) => (
                                <Link key={item.href} href={item.href} className="transition-colors hover:text-[var(--text-main)]">
                                    {t(item.key)}
                                </Link>
                            ))}
                            {rssEnabled && (
                                <a href="/sub/rss.xml" className="transition-colors hover:text-[var(--text-main)]">RSS</a>
                            )}
                        </div>
                    </div>
                </footer>
            </div>
        </>
    );
}
