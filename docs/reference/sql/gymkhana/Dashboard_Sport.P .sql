-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
Create PROCEDURE [dbo].[Dashboard_Sport] 
	AS
BEGIN
	SELECT COUNT(tma.MemberId) AS Count, tfsm.FacilityDescription
FROM            tblManualAttendance AS tma INNER JOIN
                         tblFacilitySegmentMasters AS tfsm ON tfsm.FacilityCode = tma.FacilityCode
WHERE        (tma.DocDate = '13/jul/2023')
GROUP BY tfsm.FacilityDescription

END
