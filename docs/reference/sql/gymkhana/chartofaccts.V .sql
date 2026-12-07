CREATE VIEW dbo.Chartofacccount
AS
SELECT        gl_code, gl_desc
FROM            CompAccounts.dbo.ChartofAcct
WHERE        (RIGHT(gl_code, 4) <> '0000')
