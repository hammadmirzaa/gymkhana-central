CREATE VIEW dbo.vwEBR8sum
AS
SELECT     Department, SUM(sale) AS Sale, SUM(Recoveryy) AS Recovery, SUM(advance) AS Advance, SUM(Credit) AS Credit, SUM(cash) AS Cash, 
                      SUM(Creditcard) AS CreditCard, SUM(Banks) AS Banks
FROM         dbo.vwEBR8CAL
GROUP BY Department
