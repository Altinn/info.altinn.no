export interface SubsidyFilterOption {
  id: string;
  title: string;
}

export interface SubsidyItem {
  subsidyName: string;
  subsidyIntro: string;
  url: string;
  purposes: string[];
  industries: string[];
}

export interface SubsidyOverview {
  subsidies: SubsidyItem[];
  purposeOptions: SubsidyFilterOption[];
  industryOptions: SubsidyFilterOption[];
}
