# MancStream original artwork

The 43 files from MancStream_Grafiken_Kompakt.zip are stored byte-for-byte. The 12 JPEGs under Web/Banners ship with both clients. References contains the 31 source mockups and visual references. These stay outside both app bundles. Run `sha256sum --check ARTWORK.sha256` from the repository root to verify the originals.

The Home layout uses the midnight-blue, silver and rose treatment from the dashboard and mobile references. Navigation, controls and content rows remain interactive. The two clients load the same banner images directly, without cropping, filters, overlay text, recompression or remote requests. The first banner is Manchester Original. Artwork selection and palette are persisted independently when colour matching is off.

## Reserved slots

The following names are reserved in Web/design.js. No replacement artwork has been generated.

| Slot | Original to supply |
| --- | --- |
| 13 | Diamond Love |
| 14 | Boxing Edition |
| 15 | Galaxy Edition |
| 16 | Dark Horror |
| 17 | Hollywood Premiere |
| 18 | Metallic Luxury |

When a new original arrives, copy it without conversion into Web/Banners. Preserve its extension. Move the corresponding entry from pendingBanners into banners with its exact filename, retaining the numerical slot. Keep entries sorted by slot, including pending slots if deliveries are out of sequence. Update the manifest with the new file hash and the expected available and pending lists in Tests/ui.cjs. Run catalogue tests and both package checks before distribution.
