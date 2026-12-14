declare module "kuromoji" {
  interface KuromojiBuilder {
    build(callback: (err: Error | null, tokenizer: { tokenize: (text: string) => Array<{ surface_form: string; reading?: string }> }) => void): void;
  }
  const kuromoji: {
    builder(options: { dicPath: string }): KuromojiBuilder;
  };
  export default kuromoji;
}
