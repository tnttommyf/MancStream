# MancStream original artwork

The 13 JPEGs under Web/Banners ship with both clients. Slots 06 and 14 use the final Halloween.jpg and Boxing.jpg from MancStream_Boxing_Halloween.zip byte-for-byte. The other 11 banners and 31 references come from MancStream_Grafiken_Kompakt.zip. References contains the 31 source mockups and visual references. These stay outside both app bundles. Run `sha256sum --check ARTWORK.sha256` from the repository root to verify the originals.

The Home layout uses the midnight-blue, silver and rose treatment from the dashboard and mobile references. Navigation, controls and content rows remain interactive. The two clients load the same banner images directly, without cropping, filters, overlay text, recompression or remote requests. The first banner is Manchester Original. Artwork selection and palette are persisted independently when colour matching is off.

## Reserved slots

The following names are reserved in Web/design.js. No replacement artwork has been generated.

| Slot | Original to supply |
| --- | --- |
| 13 | Diamond Love |
| 15 | Galaxy Edition |
| 16 | Dark Horror |
| 17 | Hollywood Premiere |
| 18 | Metallic Luxury |

When a new original arrives, copy it without conversion into Web/Banners. Preserve its extension. Set the exact filename in the banners array and remove its one-based slot from pendingSlots in Web/design.js. Keep slot order stable. Update ARTWORK.sha256 and Tests/ui.cjs, then check both packages.
