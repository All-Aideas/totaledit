export type Platform = "instagram" | "linkedin" | "both";
export type Objective = "virality" | "educational" | "promotional" | "inspirational";
export type Tone = "formal" | "conversational" | "motivational";
export type HashtagMode = "auto" | "manual";

export type SlideType = "hook" | "content" | "stat" | "quote" | "cta";

export interface Slide {
  type: SlideType;
  title: string;
  body: string;
  emoji?: string;
  highlight?: string; // for stat slides — the big number/data
}

export interface PostForm {
  platform: Platform;
  text: string;
  objective: Objective;
  tone: Tone;
  hashtagMode: HashtagMode;
  manualHashtags?: string;
}

export interface GeneratedPost {
  improvedText: string;
  slides: Slide[];
  hashtags: string[];
  caption: string;
}
