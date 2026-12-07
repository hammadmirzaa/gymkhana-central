CREATE VIEW dbo.vwStockFinal
AS
SELECT     head, mcate, SUM(OWBone) AS OWBone, SUM(OBLess) AS OBLess, SUM(WBoneC) AS WBoneC, SUM(BLessC) AS BLessC, SUM(WBoneR) AS WBoneR, SUM(BLessR) AS BLessR, SUM(WBoneD) 
                      AS WBoneD, SUM(BLessD) AS BLessD, resid
FROM         dbo.vwStock
WHERE     (mcate <> 'non')
GROUP BY head, mcate, resid
