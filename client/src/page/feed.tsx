import { useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import Popup from "reactjs-popup";
import { Link, useLocation } from "wouter";
import { useAlert, useConfirm } from "../components/dialog";
import { HashTag } from "../components/hashtag";
import { Waiting } from "../components/loading";
import { Markdown } from "../components/markdown";
import { client } from "../main";
import { ClientConfigContext } from "../state/config";
import { ProfileContext } from "../state/profile";
import { headersWithAuth } from "../utils/auth";
import { siteName } from "../utils/constants";
import { timeago } from "../utils/timeago";
import { Tips } from "../components/tips";
import mermaid from "mermaid";
import { useColorMode } from "../utils/darkModeUtils";
import { AdjacentSection } from "../components/adjacent_feed.tsx";
import { Identicon } from "../components/identicon";
import { renderPlantUMLDiagrams } from "../utils/plantuml";
import { ErrorPage } from "./error";

const FONT_SCALES = [0.9, 1, 1.1, 1.2];

type Feed = {
  id: number;
  title: string | null;
  content: string;
  uid: number;
  createdAt: Date;
  updatedAt: Date;
  ai_summary: string;
  hashtags: {
    id: number;
    name: string;
  }[];
  user: {
    avatar: string | null;
    id: number;
    username: string;
  };
  cover?: string | null;
  alias: string | null;
  pv: number;
  uv: number;
};

// 生成 SEO description：去掉 markdown 图片/链接/符号，折叠空白换行，截断到 150 字符
// （搜索引擎只展示前 150-160 字符，原始 markdown 和换行会被原样显示，必须清洗）
function makeDescription(content: string, maxLength = 150): string {
  return content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")   // 图片 ![alt](url)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // 链接 [text](url) → 保留文字
    .replace(/[#>*_`~-]/g, " ")             // markdown 语法符号
    .replace(/\s+/g, " ")                    // 折叠空白/换行
    .trim()
    .substring(0, maxLength);
}



export function FeedPage({ id, clean }: { id: string, clean: (id: string) => void }) {
  const { t } = useTranslation();
  const profile = useContext(ProfileContext);
  const [feed, setFeed] = useState<Feed>();
  const [error, setError] = useState<string>();
  const [headImage, setHeadImage] = useState<string>();
  const ref = useRef("");
  const contentRef = useRef<HTMLDivElement>(null);
  const colorMode = useColorMode();
  const [, setLocation] = useLocation();
  const { showAlert, AlertUI } = useAlert();
  const { showConfirm, ConfirmUI } = useConfirm();
  const [top, setTop] = useState<number>(0);
  const [readProgress, setReadProgress] = useState(0);
  const [fontScale, setFontScale] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("article_font_scale"));
      return FONT_SCALES.includes(v) ? v : 1;
    } catch {
      return 1;
    }
  });
  const [linkCopied, setLinkCopied] = useState(false);
  const config = useContext(ClientConfigContext);
  const counterEnabled = config.get<boolean>('counter.enabled');
  const [aiSummaryEnabled, setAiSummaryEnabled] = useState(config.get<boolean>('ai_summary.enabled') ?? false);

  // Listen for config changes
  useEffect(() => {
    const handleStorageChange = () => {
      const configStr = sessionStorage.getItem('config');
      if (configStr) {
        try {
          const configObj = JSON.parse(configStr);
          setAiSummaryEnabled(configObj['ai_summary.enabled'] ?? false);
        } catch (e) {
          console.error('Failed to parse config:', e);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    // Also check immediately in case the event was already fired
    handleStorageChange();

    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);
  function deleteFeed() {
    // Confirm
    showConfirm(
      t("article.delete.title"),
      t("article.delete.confirm"),
      () => {
        if (!feed) return;
        client
          .feed({ id: feed.id })
          .delete(null, {
            headers: headersWithAuth(),
          })
          .then(({ error }) => {
            if (error) {
              showAlert(error.value as string);
            } else {
              showAlert(t("delete.success"));
              setLocation("/blog");
            }
          });
      })
  }
  function topFeed() {
    const isUnTop = !(top > 0)
    const topNew = isUnTop ? 1 : 0;
    // Confirm
    showConfirm(
      isUnTop ? t("article.top.title") : t("article.untop.title"),
      isUnTop ? t("article.top.confirm") : t("article.untop.confirm"),
      () => {
        if (!feed) return;
        client
          .feed.top({ id: feed.id })
          .post({
            top: topNew,
          }, {
            headers: headersWithAuth(),
          })
          .then(({ error }) => {
            if (error) {
              showAlert(error.value as string);
            } else {
              showAlert(isUnTop ? t("article.top.success") : t("article.untop.success"));
              setTop(topNew);
            }
          });
      })
  }
  useEffect(() => {
    if (ref.current == id) return;
    setFeed(undefined);
    setError(undefined);
    setHeadImage(undefined);
    client
      .feed({ id })
      .get({
        headers: headersWithAuth(),
      })
      .then(({ data, error }) => {
        if (error) {
          setError(error.value as string);
        } else if (data && typeof data !== "string") {
          setTimeout(() => {
            setFeed(data);
            setTop(data.top);
            // Extract head image: prefer explicit cover, fallback to first image in content
            if (data.cover) {
              setHeadImage(data.cover);
            } else {
              const img_reg = /!\[.*?\]\((.*?)\)/;
              const img_match = img_reg.exec(data.content);
              if (img_match) {
                setHeadImage(img_match[1]);
              }
            }
            clean(id);
          }, 0);
        }
      });
    ref.current = id;
  }, [id, clean]);
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    // 主题切换时 Markdown 会重新渲染并把 <pre> 重置为源码，这里先从 data-mermaid 还原，
    // 保证 mermaid 始终基于原始源码渲染（避免拿到上一次残留的 SVG 导致报错/串色）
    const restoreSource = (selector: string) => {
      root.querySelectorAll<HTMLElement>(selector).forEach((pre) => {
        const src = pre.dataset.mermaid;
        if (src !== undefined) {
          // 清掉 mermaid 打的「已处理」标记，否则 mermaid.run 会跳过该节点、
          // 导致主题切换后图表停在原始语法状态（mermaid.js:14822 的 data-processed 判定）
          pre.removeAttribute("data-processed");
          pre.textContent = src;
        }
      });
    };
    restoreSource("pre.mermaid_default");
    restoreSource("pre.mermaid_dark");
    mermaid.initialize({
      startOnLoad: false,
      theme: "default",
    });
    mermaid.run({
      suppressErrors: true,
      nodes: root.querySelectorAll("pre.mermaid_default")
    }).then(() => {
      mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
      });
      mermaid.run({
        suppressErrors: true,
        nodes: root.querySelectorAll("pre.mermaid_dark")
      });
    })
    renderPlantUMLDiagrams();
  }, [feed, colorMode]);

  useEffect(() => {
    try { localStorage.setItem("article_font_scale", String(fontScale)); } catch {}
  }, [fontScale]);

  useEffect(() => {
    if (!feed) {
      setReadProgress(0);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const pct = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      setReadProgress(pct * 100);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [feed]);

  // 估算阅读时长（CJK 按字数 /300，西文按词数 /200），纯展示用
  const readingMinutes = feed
    ? Math.max(1, Math.round((feed.content.match(/[一-鿿]/g) || []).length / 300 +
        feed.content.replace(/[一-鿿]/g, " ").trim().split(/\s+/).filter(Boolean).length / 200))
    : 0;

  // canonical：有别名用别名（如 /about），否则用 /feed/:id。
  // 同一篇文章存在 /feed/:id 与 /:alias 两个入口，统一 canonical 可避免重复内容稀释权重；
  // 与 og:url 保持一致，让分享/爬虫都指向同一个主版本。
  const canonicalUrl = feed
    ? `${document.location.origin}${feed.alias ? `/${encodeURIComponent(feed.alias)}` : `/feed/${feed.id}`}`
    : document.URL;

  const changeFontScale = (dir: 1 | -1) => {
    setFontScale(prev => {
      const idx = FONT_SCALES.indexOf(prev);
      const nextIdx = Math.min(FONT_SCALES.length - 1, Math.max(0, idx + dir));
      return FONT_SCALES[nextIdx];
    });
  };

  const copyArticleLink = () => {
    const markCopied = () => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = canonicalUrl;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {}
      markCopied();
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(canonicalUrl).then(markCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  return (
    <Waiting for={feed || error}>
      {feed && !error && (
        <div className="fixed left-0 top-0 z-[60] h-[2px] w-full pointer-events-none" aria-hidden="true">
          <div className="h-full bg-[var(--primary)]" style={{ width: `${readProgress}%` }} />
        </div>
      )}
      {feed && (
        <Helmet>
          <title>{`${feed.title ?? "Unnamed"} - ${process.env.NAME}`}</title>
          <link rel="canonical" href={canonicalUrl} />
          <meta property="og:site_name" content={siteName} />
          <meta property="og:title" content={feed.title ?? ""} />
          <meta property="og:image" content={headImage ?? process.env.AVATAR} />
          <meta property="og:type" content="article" />
          <meta property="og:url" content={canonicalUrl} />
          <meta
            property="og:description"
            content={makeDescription(feed.content)}
          />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:title" content={feed.title ?? ""} />
          <meta
            name="twitter:description"
            content={makeDescription(feed.content)}
          />
          <meta name="twitter:image" content={headImage ?? process.env.AVATAR} />
          <meta name="author" content={feed.user.username} />
          <meta
            name="keywords"
            content={feed.hashtags.map(({ name }) => name).join(", ")}
          />
          <meta name="description" content={makeDescription(feed.content)} />
          {/* Article 结构化数据：让搜索结果展示富摘要（时间、作者、大图） */}
          <script type="application/ld+json">{JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            "headline": feed.title ?? "Unnamed",
            "description": makeDescription(feed.content),
            "image": headImage ?? process.env.AVATAR,
            "datePublished": new Date(feed.createdAt).toISOString(),
            "dateModified": new Date(feed.updatedAt).toISOString(),
            "author": { "@type": "Person", "name": feed.user.username },
            "publisher": { "@type": "Person", "name": process.env.NAME },
            "mainEntityOfPage": { "@type": "WebPage", "@id": canonicalUrl },
            "url": canonicalUrl,
            "keywords": feed.hashtags.map(({ name }) => name).join(", "),
          })}</script>
        </Helmet>
      )}
      {error && (
        <ErrorPage error={error}>
          {error === "Not found" && id === "about" && (
            <Tips value={t("about.notfound")} />
          )}
        </ErrorPage>
      )}
      <div className="w-full flex flex-row justify-center ani-show">
        {feed && !error && (
          <>
            <main className="w-full">
              <article
                className="c-bg-card dark:bg-neutral-900 m-2 w-full max-w-[900px] mx-auto rounded-2xl px-4 py-6 sm:px-12 sm:py-12 overflow-x-hidden shadow-[0_10px_30px_rgba(0,0,0,0.04)]"
                aria-label={feed.title ?? "Unnamed"}
              >
                <div className="flex justify-between">
                  <div>
                    <div className="mt-1 mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p
                        className="c-text-faint text-[0.75rem]"
                        title={new Date(feed.createdAt).toLocaleString()}
                      >
                        {t("feed_card.published$time", {
                          time: timeago(feed.createdAt),
                        })}
                      </p>

                      {feed.createdAt !== feed.updatedAt && (
                        <p
                          className="c-text-faint text-[0.75rem]"
                          title={new Date(feed.updatedAt).toLocaleString()}
                        >
                          {t("feed_card.updated$time", {
                            time: timeago(feed.updatedAt),
                          })}
                        </p>
                      )}

                      <span className="c-text-faint text-[0.75rem] flex items-center gap-0.5">
                        <i className="ri-time-line" />
                        {t("article.reading_time$min", { min: readingMinutes })}
                      </span>
                    </div>
                    {counterEnabled && <p className='text-[0.75rem] c-text-faint font-normal link-line'>
                      <span> {t("count.pv")} </span>
                      <span>
                        {feed.pv}
                      </span>
                      <span> |</span>
                      <span> {t("count.uv")} </span>
                      <span>
                        {feed.uv}
                      </span>
                    </p>}
                    <div className="flex flex-row items-center">
                      <h1 className="text-3xl font-bold t-primary break-all text-pretty">
                        {feed.title}
                      </h1>
                      <div className="flex-1 w-0" />
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 pt-2">
                    <div className="flex gap-1.5">
                      <button type="button"
                        aria-label={t("article.font_smaller")} title={t("article.font_smaller")}
                        onClick={() => changeFontScale(-1)} disabled={fontScale <= FONT_SCALES[0]}
                        className="flex items-center justify-center px-2.5 py-1 bg-secondary bg-button rounded-full transition text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed">A−</button>
                      <button type="button"
                        aria-label={t("article.font_larger")} title={t("article.font_larger")}
                        onClick={() => changeFontScale(1)} disabled={fontScale >= FONT_SCALES[FONT_SCALES.length - 1]}
                        className="flex items-center justify-center px-2.5 py-1 bg-secondary bg-button rounded-full transition text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed">A+</button>
                      <button type="button"
                        aria-label={t("article.copy_link")} title={linkCopied ? t("article.link_copied") : t("article.copy_link")}
                        onClick={copyArticleLink}
                        className="flex items-center justify-center px-2.5 py-1 bg-secondary bg-button rounded-full transition">
                        <i className={linkCopied ? "ri-check-line text-theme" : "ri-link"} />
                      </button>
                    </div>
                    {profile?.permission && (
                      <div className="flex gap-2">
                        <button
                          aria-label={top > 0 ? t("untop.title") : t("top.title")}
                          onClick={topFeed}
                          className={`flex-1 flex flex-col items-end justify-center px-2 py rounded-full transition ${top > 0 ? "bg-theme text-white hover:bg-theme-hover active:bg-theme-active" : "bg-secondary bg-button dark:text-neutral-400"}`}
                        >
                          <i className="ri-skip-up-line" />
                        </button>
                        <Link
                          aria-label={t("edit")}
                          href={`/writing/${feed.id}`}
                          className="flex-1 flex flex-col items-end justify-center px-2 py bg-secondary bg-button rounded-full transition"
                        >
                          <i className="ri-edit-2-line dark:text-neutral-400" />
                        </Link>
                        <button
                          aria-label={t("delete.title")}
                          onClick={deleteFeed}
                          className="flex-1 flex flex-col items-end justify-center px-2 py bg-secondary bg-button rounded-full transition"
                        >
                          <i className="ri-delete-bin-7-line text-red-500" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {feed.cover && (
                  <div className="mt-4 mb-4 overflow-hidden rounded-lg">
                    <img src={feed.cover} alt={feed.title ?? ""}
                      className="w-full max-h-96 object-cover object-center rounded-lg" />
                  </div>
                )}
                {feed.ai_summary && aiSummaryEnabled && (
                  <div className="my-6 p-4 border-l-4 c-accent c-accent-bg/[0.12] bg-[var(--accent-light)]">
                    <div className="flex items-center gap-2 mb-2">
                      <i className="ri-sparkling-2-fill c-accent-text" />
                      <span className="text-sm font-medium c-accent-text">
                        {t('ai_summary.title')}
                      </span>
                    </div>
                    <p className="text-sm c-accent-text leading-relaxed">
                      {feed.ai_summary}
                    </p>
                  </div>
                )}
                <div ref={contentRef} className="article-zoom" style={{ "--article-scale": fontScale } as CSSProperties}>
                  <Markdown content={feed.content} />
                </div>
                <div className="mt-6 flex flex-col gap-2">
                  {feed.hashtags.length > 0 && (
                    <div className="flex flex-row flex-wrap gap-x-2">
                      {feed.hashtags.map(({ name }, index) => (
                        <HashTag key={index} name={name} />
                      ))}
                    </div>
                  )}
                  <div className="mt-6 pt-6 border-t border-[var(--border)] flex flex-row items-center gap-3">
                    <img
                      src={feed.user.avatar || "/avatar.png"}
                      alt={feed.user.username}
                      className="w-10 h-10 rounded-full"
                    />
                    <div className="flex flex-col">
                      <span className="text-sm font-medium t-primary">
                        {feed.user.username}
                      </span>
                      <span className="text-xs t-secondary">
                        {t("article.author")}
                      </span>
                    </div>
                  </div>
                </div>
              </article>
              <AdjacentSection id={id} setError={setError} />
              {feed && <Comments id={`${feed.id}`} />}
              <div className="h-16" />
            </main>
          </>
        )}
      </div>
      <AlertUI />
      <ConfirmUI />
    </Waiting>
  );
}

function CommentInput({
  id,
  onRefresh,
}: {
  id: string;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const [content, setContent] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const { showAlert, AlertUI } = useAlert();
  const profile = useContext(ProfileContext);
  function errorHumanize(error: string) {
    if (error === "Unauthorized") return t("login.required");
    else if (error === "Content is required") return t("comment.empty");
    else if (error === "Email is required") return t("comment.email_required");
    else if (error === "Invalid email") return t("comment.email_invalid");
    return error;
  }
  function submit() {
    client.feed
      .comment({ feed: id })
      .post(
        { content, email: email || undefined },
        {
          headers: headersWithAuth(),
        }
      )
      .then(({ error }) => {
        if (error) {
          setError(errorHumanize(error.value as string));
        } else {
          setContent("");
          setError("");
          showAlert(t("comment.success"), () => {
            onRefresh();
          });
        }
      });
  }
  return (
    <div className="w-full m-2 max-w-[900px] mx-auto c-bg-card dark:bg-neutral-900 rounded-2xl t-primary p-6 items-end flex flex-col">
      <div className="flex flex-col w-full items-start mb-4">
        <label htmlFor="comment">{t("comment.title")}</label>
      </div>
      {!profile && (
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("comment.email_placeholder")}
          className="focus-visible:outline-none bg-secondary focus-visible:outline-theme w-full py-2 px-4 rounded-xl bg-w t-primary mb-3"
        />
      )}
      <textarea
        id="comment"
        placeholder={t("comment.placeholder.title")}
        className="c-bg-code w-full h-24 rounded-lg border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none px-3 py-2"
        value={content}
        onChange={(e) => setContent(e.target.value)}
      />
      <button
        className="mt-4 bg-theme text-white px-4 py-2 rounded-full"
        onClick={submit}
      >
        {t("comment.submit")}
      </button>
      {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
      <AlertUI />
    </div>
  );
}

type Comment = {
  id: number;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  user: {
    id: number;
    username: string;
    avatar: string | null;
    permission: number | null;
  } | null;
  guestId?: string;
  nickname?: string;
};

function Comments({ id }: { id: string }) {
  const config = useContext(ClientConfigContext);
  const [comments, setComments] = useState<Comment[]>([]);
  const [error, setError] = useState<string>();
  const ref = useRef("");
  const { t } = useTranslation();

  function loadComments() {
    client.feed
      .comment({ feed: id })
      .get({
        headers: headersWithAuth(),
      })
      .then(({ data, error }) => {
        if (error) {
          setError(error.value as string);
        } else if (data && Array.isArray(data)) {
          setComments(data);
        }
      });
  }
  useEffect(() => {
    if (ref.current == id) return;
    loadComments();
    ref.current = id;
  }, [id]);
  return (
    <>
      {config.get<boolean>('comment.enabled') &&
        <div className="m-2 flex flex-col justify-center items-center">
          <CommentInput id={id} onRefresh={loadComments} />
          {error && (
            <>
              <div className="flex flex-col wauto c-bg-card dark:bg-neutral-900 rounded-2xl t-primary m-2 p-6 items-center justify-center">
                <h1 className="text-xl font-bold t-primary">{error}</h1>
                <button
                  className="mt-2 bg-theme text-white px-4 py-2 rounded-full"
                  onClick={loadComments}
                >
                  {t("reload")}
                </button>
              </div>
            </>
          )}
          {comments.length > 0 && (
            <div className="w-full">
              {comments.map((comment) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  onRefresh={loadComments}
                />
              ))}
            </div>
          )}
        </div>
      }
    </>
  );
}

function CommentItem({
  comment,
  onRefresh,
}: {
  comment: Comment;
  onRefresh: () => void;
}) {
  const { showConfirm, ConfirmUI } = useConfirm();
  const { showAlert, AlertUI } = useAlert();
  const { t } = useTranslation();
  const profile = useContext(ProfileContext);
  function deleteComment() {
    showConfirm(
      t("delete.comment.title"),
      t("delete.comment.confirm"),
      async () => {
        client
          .comment({ id: comment.id })
          .delete(null, {
            headers: headersWithAuth(),
          })
          .then(({ error }) => {
            if (error) {
              showAlert(error.value as string);
            } else {
              showAlert(t("delete.success"), () => {
                onRefresh();
              });
            }
          });
      })
  }
  return (
    <div className="flex flex-row items-start mt-2">
      {comment.user ? (
        <img
          src={comment.user.avatar || ""}
          alt={comment.user.username}
          className="w-8 h-8 rounded-full mt-4"
        />
      ) : comment.guestId ? (
        <Identicon seed={comment.guestId} size={32} className="mt-4" />
      ) : null}
      <div className="flex flex-col flex-1 w-0 ml-2 c-bg-code rounded-lg p-4">
        <div className="flex flex-row">
          <span className="t-primary text-base font-bold">
            {comment.user ? comment.user.username : comment.nickname}
          </span>
          <div className="flex-1 w-0" />
          <span
            title={new Date(comment.createdAt).toLocaleString()}
            className="c-text-faint text-sm"
          >
            {timeago(comment.createdAt)}
          </span>
        </div>
        <p className="t-primary break-words">{comment.content}</p>
        <div className="flex flex-row justify-end">
          {(profile?.permission || (comment.user && profile?.id == comment.user.id)) && (
            <Popup
              arrow={false}
              trigger={
                <button className="px-2 py bg-secondary rounded-full">
                  <i className="ri-more-fill t-secondary"></i>
                </button>
              }
              position="left center"
            >
              <div className="flex flex-row self-end mr-2">
                <button
                  onClick={deleteComment}
                  aria-label={t("delete.comment.title")}
                  className="px-2 py bg-secondary rounded-full"
                >
                  <i className="ri-delete-bin-2-line t-secondary"></i>
                </button>
              </div>
            </Popup>
          )}
        </div>
      </div>
      <ConfirmUI />
      <AlertUI />
    </div>
  );
}
