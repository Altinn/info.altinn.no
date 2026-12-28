import {
  Article,
  ArticleHeader,
  Divider,
  List,
  Typography,
  Heading,
} from "@altinn/altinn-components";
import { Fragment } from "react";
import "./ProviderPage.scss";
import { OperationalMessage, ProviderContactInformationBlock } from "/App.Components";
import { SearchItem } from "/Components/Shared/SearchItem/SearchItem";
import BreadcrumbsView from "../../Layout/Breadcrumbs/BreadcrumbsView";
import ProvidersInline from "../../Shared/ProvidersInline/ProvidersInline";
import type { ProviderInlineItem } from "../../Shared/ProvidersInline/ProvidersInline";
import RichTextArea from "../../Shared/RichTextArea/RichTextArea";

const ProviderPage = ({
  mainIntro,
  schemas,
  operationalMessages,
  pageName,
  breadcrumb,
  contactInfo,
}: any) => {
  return (
    <>
      <Article>
        {breadcrumb && <BreadcrumbsView {...breadcrumb} />}

        {operationalMessages?.filter(Boolean).map((om: any, idx: number) => (
          <OperationalMessage {...om} key={idx} />
        ))}

        <ArticleHeader>
          <Heading size="xl" as="h1">
            {pageName}
          </Heading>
          {contactInfo && <ProviderContactInformationBlock {...contactInfo} />}
        </ArticleHeader>

        <div className="provider-page__content">
          {mainIntro && (
            <Typography as="div">
              <RichTextArea {...mainIntro} />
            </Typography>
          )}

          {schemas?.length ? (
            <List className="provider-page" size="sm" color="neutral" spacing={0}>
              {schemas.map(({ providers, title, titleLang, url, id }: any, idx: any) => {
                const providerItems: ProviderInlineItem[] = (providers || [])
                  .filter(
                    (p: any): p is typeof p & { name: string } =>
                      p?.name != null && p.name !== "",
                  )
                  .map((p: any) => ({
                    name: p.name,
                    imageUrl: p.imageUrl || "",
                    url: p.url || undefined,
                  }));

                // titleLang is set only on services served from bokmål in an
                // otherwise localized list, so a screen reader switches voice
                // for those titles (issues #705 and #713).
                return (
                  <Fragment key={id ?? idx}>
                    <SearchItem
                      className="search-item__item search-item__item--provider"
                      as="a"
                      href={url}
                      title={
                        titleLang ? <span lang={titleLang}>{title}</span> : title
                      }
                      summary={
                        providerItems.length ? (
                          <ProvidersInline
                            providers={providerItems}
                            disableLinks={true}
                          />
                        ) : undefined
                      }
                    />
                    <Divider as="li" />
                  </Fragment>
                );
              })}
            </List>
          ) : null}
        </div>
      </Article>
    </>
  );
};

export default ProviderPage;
