CREATE VIEW dbo.vwLedger1
AS
SELECT        memberid, SUM(Dr) AS Dr, SUM(Cr) AS Cr
FROM            dbo.vwLedger
GROUP BY memberid
