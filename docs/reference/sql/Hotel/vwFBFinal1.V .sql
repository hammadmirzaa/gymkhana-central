CREATE VIEW dbo.vwFBFinal1
AS
SELECT     SUM(FB) AS FB, SUM(room) AS room, SUM(Parsal) AS Parsal, SUM(staff) AS staff, SUM(banq) AS banq, SUM(discount) AS discount, SUM(service) 
                      AS service, SUM(Cafe) AS Cafe, SUM(Marala) AS Marala, SUM(gst) AS Gst
FROM         dbo.vwFBFinal
