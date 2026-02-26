/**
 * Note: When using the Node.JS APIs, the config file
 * doesn't apply. Instead, pass options directly to the APIs.
 *
 * All configuration options: https://remotion.dev/docs/config
 */

import { Config } from "@remotion/cli/config";
import { enableTailwind } from '@remotion/tailwind-v4';
import path from 'path';
import CopyPlugin from 'copy-webpack-plugin';

Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);

Config.overrideWebpackConfig((currentConfiguration) => {
  const tailwindConfig = enableTailwind(currentConfiguration);
  
  return {
    ...tailwindConfig,
    resolve: {
      ...tailwindConfig.resolve,
      alias: {
        ...tailwindConfig.resolve?.alias,
        // Fix roughjs module resolution for @excalidraw/excalidraw
        'roughjs/bin/generator': path.resolve('./node_modules/roughjs/bin/generator.js'),
        'roughjs/bin/math': path.resolve('./node_modules/roughjs/bin/math.js'),
        'roughjs/bin/rough': path.resolve('./node_modules/roughjs/bin/rough.js'),
        // Force excalidraw-animate to use dist (has try-catch for roughness:0 elements)
        'excalidraw-animate': path.resolve('./node_modules/excalidraw-animate/dist/library.js'),
      },
      // Allow imports without file extensions for ESM modules
      fullySpecified: false,
    },
    module: {
      ...tailwindConfig.module,
      rules: [
        ...(tailwindConfig.module?.rules || []),
        // Disable fullySpecified for ESM modules in node_modules
        {
          test: /\.m?js$/,
          resolve: {
            fullySpecified: false,
          },
        },
        // Handle worker files from excalidraw
        {
          test: /\.worker\.(js|ts)$/,
          use: { loader: 'worker-loader' },
        },
      ],
    },
    // Configure worker output to use blob URLs instead of file URLs
    output: {
      ...tailwindConfig.output,
      workerPublicPath: 'auto',
    },
    plugins: [
      ...(tailwindConfig.plugins || []),
      new CopyPlugin({
        patterns: [
          {
            from: path.resolve('./node_modules/@excalidraw/excalidraw/dist/dev/*.worker*.js'),
            to: '[name][ext]',
            noErrorOnMissing: true,
          },
          {
            from: path.resolve('./node_modules/@excalidraw/excalidraw/dist/prod/*.worker*.js'),
            to: '[name][ext]',
            noErrorOnMissing: true,
          },
        ],
      }),
    ],
  };
});
