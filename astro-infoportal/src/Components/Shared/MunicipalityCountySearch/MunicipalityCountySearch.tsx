import { useState } from "react";
import type { MunicipalityItem } from "/Models/Local/MunicipalityItem";
import "./MunicipalityCountySearch.scss";
import {
  Divider,
  List,
  Searchbar,
  SearchItem,
  Section,
  Typography,
} from "@altinn/altinn-components";
import { UiText, useUiLanguage } from "../UiLanguage/UiLanguage";
export interface MunicipalityCountySearchProps {
  items: MunicipalityItem[];
  whatText: string;
  searchPlaceholder: string;
  noHitText: string;
}

const MunicipalityCountySearch = ({
  items,
  whatText,
  searchPlaceholder,
  noHitText,
}: MunicipalityCountySearchProps) => {
  // Both the heading and the no-hits line are interface text sitting inside the
  // content region, which is marked with the content's language (issue #713).
  const uiLang = useUiLanguage();
  const [searchTerm, setSearchTerm] = useState("");

  const filteredItems = items.filter(
    (item: any) =>
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.parent.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return (
    <div className="municipality-county-search">
      <Typography as="h2">
        <UiText>{whatText}</UiText>
      </Typography>

      {/* placeholder and aria-label are attributes; the container carries
          the language for them (issue #713) */}
      <div
        className="municipality-county-search__search-container"
        lang={uiLang}
      >
        <Searchbar
          name="municipality-county-search"
          placeholder={searchPlaceholder}
          value={searchTerm}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setSearchTerm(e.target.value)
          }
          aria-label={searchPlaceholder}
        />
      </div>

      {searchTerm ? (
        <>
          <Section margin="section">
            <List>
              {filteredItems?.map((article: any, index: number) => (
                <div key={index}>
                  <SearchItem as="a" href={article.url} title={article.name} />
                  <Divider as="li" />
                </div>
              ))}
            </List>
          </Section>

          {filteredItems.length === 0 && (
            <p
              className="municipality-county-search__no-results"
              aria-live="polite"
              lang={uiLang}
            >
              {noHitText}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
};

export default MunicipalityCountySearch;
