import hooks from "eslint-plugin-react-hooks";
import accessibility from "eslint-plugin-jsx-a11y";

export default [
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { "react-hooks": hooks, "jsx-a11y": accessibility },
    rules: {
      ...accessibility.configs.recommended.rules,
      "react-hooks/rules-of-hooks": "error",
      "no-unreachable": "error",
      "no-duplicate-imports": "error",
    },
  },
];
