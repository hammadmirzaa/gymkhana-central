create view [dbo].[aging] as
SELECT        dbo.tblBillingMains.billingMonth, dbo.tblBillingMains.billingYear, dbo.tblBillingMains.memberId, dbo.tblFacilitySegmentMasters.FacilityName, sum(dbo.tblBillingDetails.amount) as Amount
FROM            dbo.tblBillingDetails INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode INNER JOIN
                         dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id
						 where dbo.tblBillingMains.billingMonth=1 and  dbo.tblBillingMains.billingYear=2022
						  group by  dbo.tblBillingMains.billingMonth, dbo.tblBillingMains.billingYear, dbo.tblBillingMains.memberId,dbo.tblFacilitySegmentMasters.FacilityName
union all

SELECT        MONTH(payment_date) AS Pmonth, YEAR(payment_date) AS PYear, memberId,'Payment' as FacilityName, payment_amount
FROM            dbo.payments	
where MONTH(payment_date) =1 and YEAR(payment_date) =2022
					
