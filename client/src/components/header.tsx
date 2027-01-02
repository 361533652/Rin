import { useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import ReactModal from "react-modal";
import Popup from "reactjs-popup";
import { removeCookie } from "typescript-cookie";
import { Link, useLocation } from "wouter";
import { useLoginModal } from "../hooks/useLoginModal";
import { Profile, ProfileContext } from "../state/profile";
import { Button } from "./button";
import { IconSmall } from "./icon";
import { Input } from "./input";
import { Padding } from "./padding";
import { ClientConfigContext } from "../state/config";
import { Weather } from "./weather";
import { cycleColorModePreference, getColorModePreference, type ColorModePreference } from "../utils/darkModeUtils";


export function Header({ children }: { children?: React.ReactNode }) {
    const profile = useContext(ProfileContext);
    const { t } = useTranslation()

    return useMemo(() => (
        <>
            <div id="site-header" className="fixed top-0 left-0 right-0 z-40 h-16 backdrop-blur-md border-b c-border bg-[var(--header-bg)]">
                <div className="w-screen">
                    <Padding className="mt-2 mb-2" fullWidth={true}>
                        <div className="w-full flex flex-col md:flex-row justify-between items-center gap-2 md:gap-4">
                            {/* Logo 部分 - 大屏幕显示完整信息，小屏幕显示头像和菜单按钮 */}
                            <div className="w-full md:w-auto flex justify-between items-center md:justify-start min-w-0">
                                <Link aria-label={process.env.NAME || 'home'} href="/"
                                    className="flex items-center ml-4 lg:ml-4 xl:ml-6 min-w-0">
                                    <img src={process.env.AVATAR} alt="Avatar" className="w-9 h-9 rounded-full" />
                                    <div className="hidden md:flex flex-col justify-center items-start ml-2 min-w-0">
                                        <p className="text-base font-semibold c-text-main dark:text-white whitespace-nowrap">
                                            {process.env.NAME}
                                        </p>
                                        <p className="hidden 2xl:block text-xs c-text-muted whitespace-nowrap">
                                            {process.env.DESCRIPTION}
                                        </p>
                                    </div>
                                </Link>
                                
                                {/* 移动端菜单按钮 - 显示在头像右侧 */}
                                <div className="md:hidden flex items-center mr-4">
                                    <Menu />
                                </div>
                            </div>
                            
                            {/* 导航菜单 - 大屏幕居中，小屏幕隐藏 */}
                            <div className="hidden md:flex md:w-auto justify-center flex-1 min-w-0">
                                <div className="flex flex-row items-center gap-0.5 xl:gap-1 mx-2 lg:mx-4 whitespace-nowrap">
                                    <NavBar menu={false} />
                                    {children}
                                </div>
                            </div>
                            
                            {/* 右侧功能按钮 - 大屏幕显示，小屏幕在菜单中 */}
                            <div className="hidden md:flex flex-row items-center space-x-3 mr-4 lg:mr-6 shrink-0">
                                <Weather />
                                <SearchButton hotkey />
                                <LanguageSwitch />
                                <ThemeSwitch />
                                <UserAvatar profile={profile} />
                            </div>
                        </div>
                    </Padding>
                </div>
            </div>
            <div className="h-16"></div>
        </>
    ), [profile, children, t])
}

function NavItem({ menu, title, selected, href, when = true, onClick }: {
    title: string,
    selected: boolean,
    href: string,
    menu?: boolean,
    when?: boolean,
    onClick?: () => void
}) {
    return (
        <>
            {when &&
                <Link href={href}
                    className={`${menu ? "block" : "hidden md:block"} whitespace-nowrap shrink-0 cursor-pointer duration-200 px-2.5 xl:px-3 py-1.5 rounded-xl text-sm transition-all hover:-translate-y-px ${selected ? "c-primary-bg-light c-primary-ink font-medium" : "c-text-nav hover:c-text-main hover:c-primary-bg-light/40"} dark:hover:bg-neutral-800/40`}
                    state={{ animate: true }}
                    onClick={onClick}
                >
                    {title}
                </Link>}
        </>
    )
}

function Menu() {
    const { t } = useTranslation();
    const profile = useContext(ProfileContext);
    const [isOpen, setOpen] = useState(false)

    function onClose() {
        document.body.style.overflow = "auto"
        setOpen(false)
    }

    return (
        <div className="flex flex-row items-center md:hidden">
            <button onClick={() => setOpen(true)} title={t('menu')} aria-label={t('menu')}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-white/70 dark:bg-neutral-800/70 backdrop-blur-md hover:bg-zinc-100 dark:hover:bg-neutral-700 transition-colors">
                <i className="ri-menu-line ri-lg" />
            </button>
            
            <ReactModal
                isOpen={isOpen}
                onRequestClose={onClose}
                style={{
                    content: {
                        top: "50%",
                        left: "50%",
                        right: "auto",
                        bottom: "auto",
                        marginRight: "-50%",
                        transform: "translate(-50%, -50%)",
                        padding: "0",
                        border: "none",
                        borderRadius: "16px",
                        background: "none",
                        width: "90vw",
                        maxWidth: "400px",
                        maxHeight: "80vh",
                        overflow: "auto"
                    },
                    overlay: {
                        backgroundColor: "rgba(0, 0, 0, 0.5)",
                        zIndex: 1000
                    }
                }}
                shouldCloseOnOverlayClick={true}
                shouldCloseOnEsc={true}
            >
                <div className="flex flex-col bg-white/70 dark:bg-neutral-900/70 backdrop-blur-md rounded-xl p-4 w-full shadow-2xl">
                    <div className="flex flex-col space-y-4">
                        <div className="flex flex-row justify-between items-center">
                            <div className="flex items-center">
                                <img src={process.env.AVATAR} alt="Avatar" className="w-8 h-8 rounded-xl border" />
                                <div className="flex flex-col ml-3">
                                    <p className="text-sm font-bold dark:text-white">
                                        {process.env.NAME}
                                    </p>
                                    <p className="text-xs text-neutral-500">
                                        {process.env.DESCRIPTION}
                                    </p>
                                </div>
                            </div>
                        </div>
                        
                        <div className="flex flex-row justify-between items-center p-2 bg-zinc-100 dark:bg-neutral-800 rounded-lg">
                            <Weather />
                            <SearchButton onClose={onClose} />
                            <LanguageSwitch />
                            <ThemeSwitch />
                            <UserAvatar profile={profile} />
                        </div>
                        
                        <div className="flex flex-col space-y-2">
                            <NavBar menu={true} onClick={onClose} />
                        </div>
                    </div>
                </div>
            </ReactModal>
        </div>
    )
}

function NavBar({ menu, onClick }: { menu: boolean, onClick?: () => void }) {
    const profile = useContext(ProfileContext);
    const [location] = useLocation();
    const { t } = useTranslation()
    return (
        <>
            <NavItem menu={menu} onClick={onClick} title={t('home')}
                selected={location === "/"} href="/" />
            <NavItem menu={menu} onClick={onClick} title={t('article.title')}
                selected={location === "/blog" || location.startsWith('/feed')} href="/blog" />
            <NavItem menu={menu} onClick={onClick} title={t('timeline')} selected={location === "/timeline"} href="/timeline" />
            <NavItem menu={menu} onClick={onClick} title={t('moments.title')} selected={location === "/moments"} href="/moments" />
            <NavItem menu={menu} onClick={onClick} title={t('hashtags')} selected={location === "/hashtags"} href="/hashtags" />
            <NavItem menu={menu} onClick={onClick} title={t('tools')} selected={location === "/tools" || location.startsWith("/tools")} href="/tools" />
            <NavItem menu={menu} onClick={onClick} when={profile?.permission == true} title={t('writing')}
                selected={location.startsWith("/writing")} href="/writing" />
            <NavItem menu={menu} onClick={onClick} title={t('friends.title')} selected={location === "/friends"} href="/friends" />
            <NavItem menu={menu} onClick={onClick} title={t('about.title')} selected={location === "/about"} href="/about" />
            <NavItem menu={menu} onClick={onClick} when={profile?.permission == true} title={t('settings.title')}
                selected={location === "/settings"}
                href="/settings" />
        </>
    )
}

export function ThemeSwitch({ className }: { className?: string }) {
    const { t } = useTranslation()
    const [pref, setPref] = useState<ColorModePreference>(() => getColorModePreference())
    const icon = pref === 'dark' ? 'ri-moon-line' : pref === 'light' ? 'ri-sun-line' : 'ri-computer-line'
    const label = t(`theme.${pref}`)
    return (
        <button title={label} aria-label={label} data-theme-switch
            onClick={() => setPref(cycleColorModePreference())}
            className={(className || "") + " flex rounded-full border dark:border-neutral-600 px-2 bg-transparent aspect-[1] items-center justify-center t-primary bg-button"}>
            <i className={icon}></i>
        </button>
    )
}

export function LanguageSwitch({ className }: { className?: string }) {
    const { i18n } = useTranslation()
    const label = 'Languages'
    const languages = [
        { code: 'en', name: 'English' },
        { code: 'zh-CN', name: '简体中文' },
        { code: 'zh-TW', name: '繁體中文' },
        { code: 'ja', name: '日本語' }
    ]
    return (
        <div className={className + " flex flex-row items-center"}>
            <Popup trigger={
                <button title={label} aria-label={label}
                    className="flex rounded-full border dark:border-neutral-600 px-2 bg-transparent aspect-[1] items-center justify-center t-primary bg-button">
                    <i className="ri-translate-2"></i>
                </button>
            }
                position="bottom right"
                arrow={false}
                closeOnDocumentClick
            >
                <div className="border-card">
                    <p className='font-bold t-primary'>
                        Languages
                    </p>
                    {languages.map(({ code, name }) => (
                        <button key={code} onClick={() => i18n.changeLanguage(code)}>
                            {name}
                        </button>
                    ))}
                </div>
            </Popup>
        </div>
    )
}

export function SearchButton({ className, onClose, hotkey }: { className?: string, onClose?: () => void, hotkey?: boolean }) {
    const { t } = useTranslation()
    const [isOpened, setIsOpened] = useState(false);
    const [, setLocation] = useLocation()
    const [value, setValue] = useState('')
    const label = t('article.search.title')
    useEffect(() => {
        if (!hotkey) return;
        const onKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
            if (typing) return;
            const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
            const cmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
            if (slash || cmdK) {
                e.preventDefault();
                setIsOpened(true);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [hotkey]);
    const onSearch = () => {
        const key = `${encodeURIComponent(value)}`
        setTimeout(() => {
            setIsOpened(false)
            if (value.length !== 0)
                onClose?.()
        }, 100)
        if (value.length !== 0)
            setLocation(`/search/${key}`)
    }
    return (<div className={className + " flex flex-row items-center"}>
        <button onClick={() => setIsOpened(true)} title={label} aria-label={label}
            className="flex rounded-full border dark:border-neutral-600 px-2 bg-w aspect-[1] items-center justify-center t-primary bg-button">
            <i className="ri-search-line"></i>
        </button>
        <ReactModal
            isOpen={isOpened}
            style={{
                content: {
                    top: "20%",
                    left: "50%",
                    right: "auto",
                    bottom: "auto",
                    marginRight: "-50%",
                    transform: "translate(-50%, -50%)",
                    padding: "0",
                    border: "none",
                    borderRadius: "16px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    alignItems: "center",
                    background: "none",
                },
                overlay: {
                    backgroundColor: "rgba(0, 0, 0, 0.5)",
                    zIndex: 1000,
                },
            }}
            onRequestClose={() => setIsOpened(false)}
        >
            <div className="bg-w w-full flex flex-row items-center justify-between p-4 space-x-4">
                <Input value={value} setValue={setValue} placeholder={t('article.search.placeholder')}
                    autofocus
                    onSubmit={onSearch} />
                <Button title={value.length === 0 ? t("close") : label} onClick={onSearch} />
            </div>
        </ReactModal>
    </div>
    )
}


function UserAvatar({ className, profile, onClose }: { className?: string, profile?: Profile, onClose?: () => void }) {
    const { t } = useTranslation()
    const { LoginModal, setIsOpened } = useLoginModal(onClose)
    const label = t('github_login')
    const config = useContext(ClientConfigContext);


    return (
        <> {config.get<boolean>('login.enabled') && <div className={className + " flex flex-row items-center"}>
            {profile?.avatar ? <>
                <div className="w-8 relative">
                    <img src={profile.avatar} alt="Avatar" className="w-8 h-8 rounded-full border" />
                    <div className="z-50 absolute left-0 top-0 w-10 h-8 opacity-0 hover:opacity-100 duration-300">
                        <IconSmall label={t('logout')} name="ri-logout-circle-line" onClick={() => {
                            removeCookie("token")
                            window.location.reload()
                        }} hover={false} />
                    </div>
                </div>
            </> : <>
                <button onClick={() => setIsOpened(true)} title={label} aria-label={label}
                    className="flex rounded-full border dark:border-neutral-600 px-2 bg-transparent aspect-[1] items-center justify-center t-primary bg-button">
                    <i className="ri-user-received-line"></i>
                </button>
            </>}
            <LoginModal />
        </div>
        }</>)
}