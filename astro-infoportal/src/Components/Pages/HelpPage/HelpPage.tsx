import {
  Article,
  ArticleHeader,
  Heading,
  Typography,
} from "@altinn/altinn-components";
import AccordionBlock from "../../Blocks/AccordionBlock/AccordionBlock";
import BreadcrumbsView from "../../Layout/Breadcrumbs/BreadcrumbsView";
import CopyLinkButton from "../../Shared/CopyLinkButton/CopyLinkButton";
import RichTextArea from "../../Shared/RichTextArea/RichTextArea";
import { UiText } from "../../Shared/UiLanguage/UiLanguage";
import HelpPageToc from "./HelpPageToc";
import { useOpenLinkedAccordion } from "./useOpenLinkedAccordion";
import "./HelpPage.scss";
import { Card } from "@digdir/designsystemet-react";
import ContentArea from "/Components/Shared/ContentArea/ContentArea";

const HelpPage = ({
  pageName,
  leadText,
  sections,
  tableOfContentsLabel,
  copyLinkLabel,
  linkCopiedMessage,
  breadcrumb,
  contactBlocks,
  contactBlocksHeading,
  translatedContactBlocksHeading,
}: any) => {
  useOpenLinkedAccordion();

  return (
    <Article>
      {breadcrumb && <BreadcrumbsView {...breadcrumb} />}
      <ArticleHeader>
        <Heading size="xl" as="h1">
          {pageName}
        </Heading>
        {leadText && (
          <Typography as="div" className="help-page__lead-text">
            <RichTextArea {...leadText} />
          </Typography>
        )}
      </ArticleHeader>

      <HelpPageToc sections={sections} label={tableOfContentsLabel} />

      {sections?.map((section: any) => (
        <section
          key={section.id}
          id={section.anchorId}
          className="help-page__section"
        >
          <Heading size="lg" as="h2" className="help-page__section-heading">
            {section.heading}
          </Heading>

          {section.leadText && (
            <Typography as="div">
              <RichTextArea {...section.leadText} />
            </Typography>
          )}

          {section.accordions.length > 0 && (
            <Card color="neutral">
              {section.accordions.map((accordion: any) => (
                <AccordionBlock
                  key={accordion.anchorId}
                  id={accordion.anchorId}
                  heading={accordion.heading}
                  description={accordion.content}
                  headingLevel="h3"
                >
                  <CopyLinkButton
                    anchorId={accordion.anchorId}
                    label={copyLinkLabel}
                    copiedMessage={linkCopiedMessage}
                  />
                </AccordionBlock>
              ))}
            </Card>
          )}
        </section>
      ))}

      {contactBlocks && (
        <section className="help-page__help-content">
          <Heading size="lg" as="h2" className="help-page__section-heading">
            {/* The editor's heading, or the interface fallback text */}
            {contactBlocksHeading ?? (
              <UiText>{translatedContactBlocksHeading}</UiText>
            )}
          </Heading>
          <ContentArea {...contactBlocks} />
        </section>
      )}
    </Article>
  );
};

export default HelpPage;
