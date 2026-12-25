import { useTranslation } from 'react-i18next'
import { Button } from '../components/button'
import { SeoHead } from '../components/seo-head'
import { useSiteConfig } from "../hooks/useSiteConfig";

export function ErrorPage({error}: {error?: string}) {
    const { t } = useTranslation()
    const siteConfig = useSiteConfig();
    return (
        <>
            <SeoHead
                title={`${t('error.title')} - ${siteConfig.name}`}
                ogTitle={t('error.title')}
                noindex={true}
            />
            <div className="w-full flex flex-row justify-center ani-show">
                    <div className="flex flex-col wauto rounded-2xl bg-w m-2 p-6 items-center justify-center space-y-2">
                    <h1 className="text-xl font-bold t-primary">{error}</h1>
                    <Button
                        title={t("index.back")}
                        onClick={() => (window.location.href = "/")}
                    />
                </div>
            </div>
        </>
    );
}
