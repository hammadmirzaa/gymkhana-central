CREATE VIEW dbo.ToClearTable
AS
SELECT     tableno, status
FROM         dbo.TableMain
WHERE     (status = 0)
