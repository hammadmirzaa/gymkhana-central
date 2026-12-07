CREATE VIEW dbo.VDetail
AS
SELECT     dbo.RecAcc.Code, dbo.RecAcc.Dr, dbo.RecAcc.Cr, dbo.RecAcc.Tdate, dbo.Account.EType, dbo.Account.Name
FROM         dbo.Account INNER JOIN
                      dbo.RecAcc ON dbo.Account.code = dbo.RecAcc.Code
