/*WHERE     (dbo.Account.EType = '2006-2006') AND (ChartofAcct.gl_code = '07-06-0001') AND (vDETAIL.vDate <= '31/dec/2006')


*/
CREATE VIEW dbo.vwCF_new
AS
SELECT     SUM(dbo.Account.Dr) - SUM(dbo.Account.Cr) AS opening, SUM(dbo.RecAcc.Dr) - SUM(dbo.RecAcc.Cr) AS cur, MAX(dbo.RecAcc.Tdate) AS cdate
FROM         dbo.Account INNER JOIN
                      dbo.RecAcc ON dbo.Account.code = dbo.RecAcc.Code
WHERE     (dbo.Account.EType = 1) AND (dbo.RecAcc.Tdate <= '31/dec/2006')
