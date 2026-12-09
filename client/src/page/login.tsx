import { t } from "i18next";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { ButtonWithLoading } from "../components/button";
import { Input } from "../components/input";
import { client, oauth_url } from "../app/runtime";
import { setAuthToken } from "../utils/auth";
import { getLoginRedirectPath } from "../utils/auth-redirect";

export function LoginPage() {
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [authStatus, setAuthStatus] = useState<{ github: boolean; password: boolean }>({ github: false, password: false });
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [, setLocation] = useLocation();

    // Fetch auth status on mount
    useEffect(() => {
        client.auth.status().then(({ data }) => {
            if (data) {
                setAuthStatus(data);
            }
        });
    }, []);

    const handleLogin = async () => {
        if (!username || !password) {
            setError(t('login.error.empty'));
            return;
        }

        setIsLoading(true);
        setError('');

        try {
            const { data, error: apiError } = await client.auth.login({ username, password });

            if (apiError) {
                setError(t('login.error.invalid'));
                setIsLoading(false);
                return;
            }

            if (data?.success) {
                // Save token to localStorage for cross-domain auth
                if (data.token) {
                    setAuthToken(data.token);
                }
                setLocation(getLoginRedirectPath(window.location.search));
                window.location.reload();
            } else {
                setError(t('login.error.failed'));
            }
        } catch (err) {
            setError(t('login.error.network'));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex items-center justify-center my-10 px-4">
            <div className="w-full max-w-md flex flex-col items-center justify-between p-7 sm:p-8 space-y-4 rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] text-[rgb(var(--rin-ink-rgb))] shadow-xs">
                <div className="text-center space-y-1">
                    <h1 className="text-xl font-bold">{t('login.title')}</h1>
                    <p className="text-xs text-[rgb(var(--rin-ink-muted-rgb))]">登录画廊工作台或关联 GitHub 账号</p>
                </div>

                {/* Error message */}
                {error && (
                    <p className="text-xs text-rose-500">{error}</p>
                )}

                {/* Password login form */}
                {authStatus.password && (
                    <>
                        <Input
                            value={username}
                            setValue={setUsername}
                            placeholder={t('login.username.placeholder')}
                            disabled={isLoading}
                            autofocus
                        />
                        <Input
                            value={password}
                            setValue={setPassword}
                            placeholder={t('login.password.placeholder')}
                            type="password"
                            onSubmit={handleLogin}
                            disabled={isLoading}
                        />
                        <div className="flex flex-row items-center pt-1 w-full justify-center">
                            <ButtonWithLoading
                                title={isLoading ? t("login.loading") : t("login.title")}
                                onClick={handleLogin}
                                loading={isLoading}
                            />
                        </div>
                    </>
                )}

                {/* OAuth options */}
                {authStatus.github && (
                    <div className="flex flex-col justify-center items-center space-y-2.5 pt-2 w-full border-t border-[rgb(var(--rin-hairline-rgb)/0.65)]">
                        {authStatus.password && <p className="text-xs text-[rgb(var(--rin-ink-muted-rgb))]">{t('login.or')}</p>}
                        {!authStatus.password && <p className="text-xs text-[rgb(var(--rin-ink-muted-rgb))]">{t('login.oauth_only')}</p>}
                        <button
                            type="button"
                            onClick={() => {
                                window.location.href = `${oauth_url}`;
                            }}
                            className="inline-flex items-center justify-center gap-2 w-full rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-canvas-rgb))] px-4 py-2 text-xs font-medium text-[rgb(var(--rin-ink-rgb))] hover:border-theme/45 hover:text-theme transition-colors cursor-pointer"
                        >
                            <i className="ri-github-fill text-base" />
                            <span>{t('github_login')}</span>
                        </button>
                    </div>
                )}

                {/* No auth methods available */}
                {!authStatus.github && !authStatus.password && (
                    <p className="text-xs text-rose-500">{t('login.no_methods')}</p>
                )}
            </div>
        </div>
    );
}
