CREATE view vwEBRFINAL as
SELECT     * FROM         vwEBR1sum  
UNION ALL
SELECT     * FROM         vwEBR4sum
UNION ALL
SELECT     * FROM         vwEBR5sum
UNION ALL
SELECT     *
FROM         vwEBR8sum
UNION ALL
SELECT     *
FROM         vwEBR11
UNION ALL
SELECT     *
FROM         vwEBR7
UNION ALL
SELECT     *
FROM         vwEBR6
UNION ALL
SELECT     *
FROM         vwEBR12
UNION ALL
SELECT     *
FROM         vwEBR10sum
UNION ALL
SELECT     *
FROM         vwEBR9
