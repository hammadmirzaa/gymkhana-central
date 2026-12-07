CREATE VIEW dbo.vwTrailOpen
AS
SELECT     dbo.RecAcc.Code, dbo.Account.Name, SUM(dbo.RecAcc.Dr) AS D, SUM(dbo.RecAcc.Cr) AS C, SUM(dbo.RecAcc.Dr) - SUM(dbo.RecAcc.Cr) AS B
FROM         dbo.Account INNER JOIN
                      dbo.RecAcc ON dbo.Account.Code = dbo.RecAcc.Code
GROUP BY dbo.RecAcc.Code, dbo.Account.Name




