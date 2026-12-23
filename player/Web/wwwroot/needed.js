// Which of the player's own files are worth copying to the device. Everything else is waste there.
const libs = new Set(`Assembly-CSharp UnityStubs Waylith Waylith.UnityCompat Waylith.Windowing Waylith.AssetBake Waylith.VideoDecode com.rlabrecque.steamworks.net
Brutal.Core.Logging Brutal.Core.Numerics Brutal.Core.Collections Brutal.Core.Common Brutal.Core.Strings Brutal.Core.Memory Brutal.Vulkan Brutal.Vulkan.Abstractions Brutal.Vulkan.Vma Brutal.Stb Brutal.Texture Brutal.Slang Brutal.Ktx Brutal.Gli Brutal.Interop
ISharpZipLib AssetsTools.NET AssetsTools.NET.Texture Fmod5Sharp PsdSharp ZstdSharp K4os.Compression.LZ4 K4os.Compression.LZ4.Streams K4os.Hash.xxHash CommunityToolkit.HighPerformance AssetRipper.TextureDecoder NAudio.Core OggVorbisEncoder System.IO.Hashing
Microsoft.Extensions.Logging Microsoft.Extensions.Logging.Abstractions Microsoft.Extensions.Logging.Console Microsoft.Extensions.Logging.Configuration Microsoft.Extensions.ObjectPool Microsoft.Extensions.DependencyInjection Microsoft.Extensions.DependencyInjection.Abstractions Microsoft.Extensions.Configuration Microsoft.Extensions.Configuration.Abstractions Microsoft.Extensions.Configuration.Binder Microsoft.Extensions.Options Microsoft.Extensions.Options.ConfigurationExtensions Microsoft.Extensions.Primitives`.split(/\s+/));
export function needed(path, { expansions = [], language = 'English' } = {}) {
  if (!path.includes('/')) return path === 'Assets.zip' || path === 'Version.txt' || (path.endsWith('.dll') && libs.has(path.slice(0, -4)));
  const [top, pack, area, item] = path.split('/');
  if (top === 'IpadMods') return true; // prepared by tools/prepare-mods.mjs, shown to the game as its Mods folder
  if (top !== 'Data' || !(pack === 'Core' || expansions.includes(pack))) return false;
  if (/\.(spv-cache|psd|pdb|md)$/i.test(path) || (area === 'About' && /\.(png|jpg)$/i.test(path))) return false;
  return area !== 'Languages' || item === language || item.startsWith(language + ' (');
}
