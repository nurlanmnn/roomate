import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

export const prepareAvatar = async (uri: string): Promise<string> => {
  const image = await manipulateAsync(uri, [{ resize: { width: 512, height: 512 } }],
    { compress: 0.8, format: SaveFormat.JPEG, base64: true });
  return `data:image/jpeg;base64,${image.base64}`;
};

export const prepareReceipt = async (asset: { uri: string; width: number; height: number }): Promise<string> => {
  const resize = asset.width >= asset.height ? { width: Math.min(1600, asset.width) } : { height: Math.min(1600, asset.height) };
  const image = await manipulateAsync(asset.uri, [{ resize }], { compress: 0.7, format: SaveFormat.JPEG, base64: true });
  return `data:image/jpeg;base64,${image.base64}`;
};
