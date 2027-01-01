import { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Helmet } from 'react-helmet'
import { Link } from 'wouter'
import { siteName } from '../utils/constants'

export function ErrorPage({ error, children }: { error?: string, children?: ReactNode }) {
    const { t } = useTranslation()
    const title = !error || error === 'Not found' ? t('error.not_found') : error
    return (
        <>
            <Helmet>
                <title>{`${title} - ${process.env.NAME}`}</title>
                <meta name="description" content={`${title} - ${siteName}`} />
                <meta property="og:site_name" content={siteName} />
                <meta property="og:title" content={title} />
                <meta property="og:image" content={process.env.AVATAR} />
            </Helmet>
            <main className="w-full flex-1 flex flex-col items-center justify-center min-h-[55vh] ani-show">
                <div className="wauto max-w-lg w-full text-center rounded-2xl bg-w c-border c-shadow px-8 py-12 my-8">
                    <div className="mx-auto mb-6 w-16 h-16 rounded-full c-primary-bg-light c-primary-ink flex items-center justify-center text-3xl">
                        <i className="ri-compass-3-line" />
                    </div>
                    <h1 className="text-2xl font-bold t-primary mb-3 break-words">{title}</h1>
                    <p className="text-sm c-text-muted leading-relaxed mb-8">
                        {t('error.hint')}
                    </p>
                    {children && <div className="mb-6">{children}</div>}
                    <div className="flex flex-row flex-wrap gap-3 justify-center">
                        <Link href="/"
                            className="px-6 py-2.5 rounded-full bg-theme text-white text-sm font-medium hover:opacity-90 transition-opacity">
                            {t('index.back')}
                        </Link>
                        <Link href="/blog"
                            className="px-6 py-2.5 rounded-full c-border c-text-main text-sm font-medium hover:c-primary-bg-light transition-colors">
                            {t('article.title')}
                        </Link>
                    </div>
                </div>
            </main>
        </>
    );
}
