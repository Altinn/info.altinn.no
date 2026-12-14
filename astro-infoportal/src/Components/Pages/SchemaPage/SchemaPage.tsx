import {
  Alert,
  Article,
  ArticleHeader,
  Button,
  Divider,
  DsLink,
  Heading,
  Section,
  Typography,
} from "@altinn/altinn-components";
import { ContentArea, OperationalMessage, RichTextArea } from "/App.Components";
import "./SchemaPage.scss";
import {
  BankNoteIcon,
  ClockDashedIcon,
  HourglassIcon,
} from "@navikt/aksel-icons";
import BreadcrumbsView from "../../Layout/Breadcrumbs/BreadcrumbsView";
import { UiText } from "../../Shared/UiLanguage/UiLanguage";
import MunicipalityCountySearch from "../../Shared/MunicipalityCountySearch/MunicipalityCountySearch";
import ProvidersInline, {
  type ProviderInlineItem,
} from "../../Shared/ProvidersInline/ProvidersInline";
import type {SchemaPageProps} from './SchemaPage.types';
import RichTextMetadata, {
  type RichTextMetadataItem,
} from "../../Shared/RichTextMetadata/RichTextMetadata";

const SchemaPage = ({
  schemaPageNameText,
  schemaCode,
  mainBody,
  operationalMessages,
  startSchemaLink,
  startSchemaLinkText,
  buttonInboxText,
  accordianList,
  providerPages,
  preInstansiated,
  schemaNotInUse,
  deactivateButton,
  deadline,
  deadlineText,
  processTime,
  processTimeText,
  fee,
  feeText,
  securityLevelInfo,
  shallowLink,
  shallowLinkText,
  promoArea,
  breadcrumb,
  areThereMunicipalities,
  areThereCounties,
  municipalityItems,
  whatMunicipalityCountyText,
  searchForMunicipalityCountyText,
  noHitText,
  orangeMessage,
  orangeMessageTitle,
}: SchemaPageProps) => {
  const title = schemaPageNameText
    ? schemaCode
      ? `${schemaPageNameText} (${schemaCode})`
      : schemaPageNameText
    : "Skjema";

  const startSchemaLinkButton =
    startSchemaLink &&
    (preInstansiated || (!schemaNotInUse && !deactivateButton)) ? (
      <Button as="a" href={startSchemaLink} className="altinn-skjema-link">
        <UiText>
          {preInstansiated
            ? (buttonInboxText ?? "Åpne")
            : (startSchemaLinkText ?? "Start")}
        </UiText>
      </Button>
    ) : null;

  const shallowLinkButton = shallowLink ? (
    <DsLink href={shallowLink} className="external-skjema-link">
      {/* Built from t("schema.shallowLink") plus the target's domain, so the
          whole label is interface text (issue #713). */}
      <UiText>{shallowLinkText}</UiText>
    </DsLink>
  ) : null;

  const owners: ProviderInlineItem[] = (providerPages || [])
    .filter((p: any) => p.providerIcon)
    .map((p: any) => ({
      name: p.providerIcon?.name || "",
      imageUrl: p.providerIcon?.imageUrl || "",
      url: p.url || "#",
      title: p.showAllSchemesLinKText,
    }));

  const metadataItems: RichTextMetadataItem[] = [];
  if (deadline) {
    metadataItems.push({
      icon: ClockDashedIcon,
      label: deadlineText || "",
      content: deadline,
    });
  }
  if (processTime) {
    metadataItems.push({
      icon: HourglassIcon,
      label: processTimeText || "",
      content: processTime,
    });
  }
  if (fee) {
    metadataItems.push({
      icon: BankNoteIcon,
      label: feeText || "",
      content: fee,
    });
  }

  return (
    <Article>
      {breadcrumb && <BreadcrumbsView {...breadcrumb} />}

      {operationalMessages?.filter(Boolean).map((operationalmessage: any, idx: number) => (
        <OperationalMessage
          {...operationalmessage}
          key={operationalmessage.pageName || operationalmessage.message || idx}
        />
      ))}

      <section className="schema-page">
        <ArticleHeader>
          <Heading size="xl" as="h1">
            {title}
          </Heading>
          {owners.length > 0 && <ProvidersInline providers={owners} />}
        </ArticleHeader>

        {(Boolean(orangeMessageTitle?.trim()) ||
          (orangeMessage?.items?.length ?? 0) > 0) && (
          <Section margin="section">
            {/* Alert always renders its heading element; normalise a blank
                title to "" so the empty-heading CSS net (#530) hides it. */}
            <Alert
              variant="warning"
              heading={orangeMessageTitle?.trim() ? orangeMessageTitle : ""}
            >
              <RichTextArea {...orangeMessage} />
            </Alert>
          </Section>
        )}
        {securityLevelInfo && (
          <Typography as="div">
            {securityLevelInfo && <p>{securityLevelInfo}</p>}
          </Typography>
        )}
        {mainBody && (
          <Typography as="div">
            <RichTextArea {...mainBody} />
          </Typography>
        )}

        {(metadataItems.length > 0 ||
          shallowLinkButton ||
          startSchemaLinkButton) && (
          <Section align="start" spacing={4}>
            {metadataItems.length > 0 && (
              <>
                <Divider />
                <RichTextMetadata items={metadataItems} />
              </>
            )}
            <div className="schema-page__button">
              {shallowLinkButton || startSchemaLinkButton}
            </div>
          </Section>
        )}

        {accordianList && <ContentArea {...accordianList} />}
      </section>
      {(areThereMunicipalities || areThereCounties) &&
        municipalityItems &&
        whatMunicipalityCountyText &&
        searchForMunicipalityCountyText &&
        noHitText && (
          <MunicipalityCountySearch
            items={municipalityItems}
            whatText={whatMunicipalityCountyText}
            searchPlaceholder={searchForMunicipalityCountyText}
            noHitText={noHitText}
          />
        )}

      {promoArea && <ContentArea {...promoArea} />}
    </Article>
  );
};

export default SchemaPage;
