CREATE VIEW dbo.vwDIConsump
AS
SELECT     Code, SUM(Qty) AS Qty, ISize, SUM(chwm) AS chwm, SUM(chbl) AS chbl, SUM(mwb) AS mwb, SUM(mbl) AS mbl, SUM(bmins) AS bmins, SUM(bls) AS bls, SUM(fishWB) AS fish, SUM(fishBL) 
                      AS fishBL, SUM(prawnWB) AS prawns, SUM(prawnBL) AS prawnbl, menuid, resid
FROM         dbo.vwDICUNS
GROUP BY Code, ISize, menuid, resid
