import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import configPrettier from 'eslint-config-prettier/flat'
import importX from 'eslint-plugin-import-x'
import pluginVue from 'eslint-plugin-vue'
import vueA11y from 'eslint-plugin-vuejs-accessibility'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// .vue 文件由 vue-eslint-parser 解析后交给 typescript-eslint；这里只借用规则集，不覆盖 parser。
const tsTypeCheckedRules = Object.assign(
  {},
  ...tseslint.configs.recommendedTypeChecked.map((config) => config.rules ?? {}),
)

export default defineConfig([
  globalIgnores([
    'dist/**',
    'dev-dist/**',
    'coverage/**',
    'node_modules/**',
    'public/**',
    'android/**',
    'ios/**',
  ]),
  {
    files: ['**/*.{js,mjs,ts,mts,vue}'],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    files: [
      '*.{js,mjs}',
      'vite.config.ts',
      'capacitor.config.ts',
      'src/test/**/*.ts',
      '**/*.spec.ts',
    ],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
  },
  {
    files: ['**/*.{ts,mts}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.vue'],
    extends: [pluginVue.configs['flat/recommended'], vueA11y.configs['flat/recommended']],
    plugins: {
      '@typescript-eslint': tseslint.plugin,
    },
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.vue'],
      },
    },
    rules: {
      ...tsTypeCheckedRules,
      // 页面组件用 Page 结尾，无需多词
      'vue/multi-word-component-names': 'off',
      // 可选 prop 由 TS 类型约束，无需运行时默认值
      'vue/require-default-prop': 'off',
    },
  },
  {
    files: ['**/*.{ts,mts,vue}'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/ui/**/*.{ts,vue}', 'src/domain/**/*.{ts,vue}'],
    rules: {
      // 分层约束：UI / domain 只能通过 data/ports 端口与 app/providers 访问数据
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['dexie', '@/data/local', '@/data/local/*', '@/data/sync', '@/data/sync/*'],
              message:
                'UI / domain 不允许直接依赖本地数据实现，请使用 data/ports 端口与 app/providers。',
            },
          ],
        },
      ],
    },
  },
  configPrettier,
  {
    files: ['**/*.{js,mjs,ts,mts,vue}'],
    plugins: { 'import-x': importX },
    settings: {
      'import-x/internal-regex': '^@/',
    },
    rules: {
      // 所有控制流语句必须使用花括号，禁止 if (cond) return
      curly: ['error', 'all'],
      // 外部依赖、项目内依赖与纯类型导入之间空一行
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', ['internal', 'parent', 'sibling', 'index']],
          'newlines-between': 'always',
        },
      ],
    },
  },
])
